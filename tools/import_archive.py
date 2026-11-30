#!/usr/bin/env python3
"""Build a deterministic, read-only browse index from the preserved archive."""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import os
import posixpath
import re
import sys
import tempfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit


PARSER_VERSION = "5"
ARCHIVE_ROOT = "balladearkivet"
VARIANT_PATTERN = re.compile(
    r"^tekster_html/(?P<group>[a-f])/(?P<tsb>[a-f]\d+[a-z]?)_(?P<sequence>\d+)\.html$",
    re.IGNORECASE,
)
HEADER_PATTERN = re.compile(
    r"\bTSB\s*:\s*([^,]+),\s*BIN\s*:\s*([^)]+)",
    re.IGNORECASE,
)
TABLE_END_PATTERN = re.compile(rb"</\s*TABLE\s*>", re.IGNORECASE)
CUSTOM_TAGS = {
    "DATO",
    "SAMLAR",
    "KJELDE",
    "STAD",
    "NAMN",
    "REFRENG",
    "SIGNATUR",
    "OTITTEL",
    "SUP",
    "REFENG",
    "NAMNM",
    "NANM",
    "NAVN",
}
METADATA_TAGS = {"DATO", "SAMLAR", "KJELDE", "STAD"}
STANDARD_TAGS = {
    tag.upper()
    for tag in (
        "a abbr address area article aside audio b base basefont bdi bdo blockquote "
        "body br button canvas caption center cite code col colgroup data datalist dd "
        "del details dfn dialog dir div dl dt em embed fieldset figcaption figure font "
        "footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html i iframe img "
        "input ins kbd label legend li link main map mark menu meta meter nav nobr noframes "
        "noscript object ol optgroup option p param picture pre progress q rp rt ruby s "
        "samp script section select small source span strike strong style sub summary sup "
        "table tbody td template textarea tfoot th thead time title tr track tt u ul var "
        "video wbr xmp"
    ).split()
}
VOID_TAGS = {
    "AREA",
    "BASE",
    "BR",
    "COL",
    "EMBED",
    "HR",
    "IMG",
    "INPUT",
    "LINK",
    "META",
    "PARAM",
    "SOURCE",
    "TRACK",
    "WBR",
}
KNOWN_TAGS = STANDARD_TAGS | CUSTOM_TAGS
# Mistyped archive tags such as "/NAMN>", "NAMN>", ">NAMN>" or "< NAMN>" that an
# HTML parser reads as plain text. Only exact upper-case archive tag names match.
MALFORMED_TAG_FRAGMENT_PATTERN = re.compile(
    r"(?P<space>[ \t])?(?P<fragment>(?:<\s*|>)?(?P<closing>/)?(?P<tag>"
    + "|".join(sorted(CUSTOM_TAGS, key=len, reverse=True))
    + r")>|<(?P<closing2>/)(?P<tag2>HTML|BODY)\b(?!\s*>))"
)
WELL_FORMED_BARE_START_TAG_PATTERN = re.compile(r"<[A-Za-z][A-Za-z0-9]*\s*>")
ENCODING_OVERRIDES = {
    f"{ARCHIVE_ROOT}/om_ballpro/balpro.html": "windows-1252",
    f"{ARCHIVE_ROOT}/ballader_om_ball_eng/om_ballader_eng.html": "windows-1252",
}
class ImportFailure(Exception):
    """Raised when source integrity or required import invariants fail."""


@dataclass(slots=True)
class HtmlNode:
    tag: str
    attributes: dict[str, str | None]
    children: list[HtmlNode | str] = field(default_factory=list)
    start_offset: int | None = None
    end_offset: int | None = None


def _line_offsets(text: str) -> list[int]:
    return [0, *(match.end() for match in re.finditer("\n", text))]


class _ForwardingParser(HTMLParser):
    """Re-tokenises text swallowed by a bogus start tag into the outer parser."""

    def __init__(self, outer: SourceHtmlParser, text: str, base_offset: int) -> None:
        super().__init__(convert_charrefs=False)
        self.outer = outer
        self.base_offset = base_offset
        self.line_offsets = _line_offsets(text)

    def _forward(self, method, *args) -> None:
        line, column = self.getpos()
        local = self.line_offsets[min(line - 1, len(self.line_offsets) - 1)] + column
        previous = self.outer.offset_override
        self.outer.offset_override = self.base_offset + local
        try:
            method(*args)
        finally:
            self.outer.offset_override = previous

    def handle_starttag(self, tag, attrs):
        self._forward(self.outer.handle_starttag, tag, attrs, self.get_starttag_text())

    def handle_startendtag(self, tag, attrs):
        self._forward(
            self.outer.handle_startendtag, tag, attrs, self.get_starttag_text()
        )

    def handle_endtag(self, tag):
        self._forward(self.outer.handle_endtag, tag)

    def handle_data(self, data):
        self._forward(self.outer.handle_data, data)

    def handle_entityref(self, name):
        self._forward(self.outer.handle_entityref, name)

    def handle_charref(self, name):
        self._forward(self.outer.handle_charref, name)


class SourceHtmlParser(HTMLParser):
    """Tolerant token tree that keeps text order and character offsets.

    Mistyped archive tags that would otherwise leak into derived text (for
    example ``Veneros' /NAMN>han``) or swallow text into a bogus start tag (for
    example ``<Julands/NAMN>``) are repaired in the derived tree only. Every
    repair is logged in ``markup_repairs`` with its exact source text and
    offset; the source string itself is never modified.
    """

    def __init__(self, source: str) -> None:
        super().__init__(convert_charrefs=False)
        self.source = source
        self.root = HtmlNode("#DOCUMENT", {})
        self.stack = [self.root]
        self.unmatched_end_tags: list[str] = []
        self.markup_repairs: list[dict[str, object]] = []
        self.offset_override: int | None = None
        self.line_offsets = _line_offsets(source)
        self._pending_text: list[str] = []
        self._pending_offset = 0

    def _offset(self) -> int:
        if self.offset_override is not None:
            return self.offset_override
        line, column = self.getpos()
        return self.line_offsets[min(line - 1, len(self.line_offsets) - 1)] + column

    def _flush_text(self) -> None:
        if not self._pending_text:
            return
        text = "".join(self._pending_text)
        self._pending_text = []
        cursor = self._pending_offset
        position = 0
        for match in MALFORMED_TAG_FRAGMENT_PATTERN.finditer(text):
            following = text[match.end() : match.end() + 1]
            drop_space = bool(match.group("space")) and (
                not following or not following.isalnum()
            )
            removed_start = match.start() if drop_space else match.start("fragment")
            removed = text[removed_start : match.end()]
            if removed_start > position:
                self.stack[-1].children.append(text[position:removed_start])
            position = match.end()
            found = self.source.find(removed, cursor)
            offset = found if found >= 0 else None
            if found >= 0:
                cursor = found + len(removed)
            tag = match.group("tag") or match.group("tag2")
            closing = bool(match.group("closing") or match.group("closing2"))
            self.markup_repairs.append(
                {
                    "kind": "malformed-end-tag" if closing else "malformed-start-tag",
                    "tag": tag,
                    "sourceText": removed,
                    "offset": offset,
                }
            )
            if closing:
                self._close(tag, offset + len(removed) if offset is not None else None)
            else:
                node = HtmlNode(tag, {}, start_offset=offset)
                self.stack[-1].children.append(node)
                self.stack.append(node)
        if position < len(text):
            self.stack[-1].children.append(text[position:])

    def _close(self, tag: str, end_offset: int | None) -> None:
        for index in range(len(self.stack) - 1, 0, -1):
            node = self.stack[index]
            if node.tag == tag:
                node.end_offset = end_offset
                del self.stack[index:]
                return
        self.unmatched_end_tags.append(tag)

    def _append_node(
        self, tag: str, attrs: list[tuple[str, str | None]], push: bool
    ) -> None:
        node = HtmlNode(
            tag.upper(),
            dict(attrs),
            start_offset=self._offset(),
        )
        self.stack[-1].children.append(node)
        if push and node.tag not in VOID_TAGS:
            self.stack.append(node)

    def _recover_bogus_start_tag(self, tag: str, raw: str | None) -> bool:
        """Treat ``<Text…>`` with an unknown, malformed tag as stray ``<`` + text."""
        if raw is None or tag.upper() in KNOWN_TAGS:
            return False
        if WELL_FORMED_BARE_START_TAG_PATTERN.fullmatch(raw):
            return False
        offset = self._offset()
        self.markup_repairs.append(
            {
                "kind": "stray-less-than",
                "tag": None,
                "sourceText": "<",
                "offset": offset,
            }
        )
        forwarder = _ForwardingParser(self, raw[1:], offset + 1)
        forwarder.feed(raw[1:])
        forwarder.close()
        return True

    def handle_starttag(
        self, tag: str, attrs: list[tuple[str, str | None]], raw: str | None = None
    ) -> None:
        self._flush_text()
        if self._recover_bogus_start_tag(tag, raw or self.get_starttag_text()):
            return
        self._append_node(tag, attrs, push=True)

    def handle_startendtag(
        self, tag: str, attrs: list[tuple[str, str | None]], raw: str | None = None
    ) -> None:
        self._flush_text()
        if self._recover_bogus_start_tag(tag, raw or self.get_starttag_text()):
            return
        self._append_node(tag, attrs, push=False)

    def handle_endtag(self, tag: str) -> None:
        self._flush_text()
        offset = self._offset()
        end = self.source.find(">", offset)
        self._close(tag.upper(), end + 1 if end >= 0 else offset)

    def _add_text(self, text: str) -> None:
        if not self._pending_text:
            self._pending_offset = self._offset()
        self._pending_text.append(text)

    def handle_data(self, data: str) -> None:
        self._add_text(data)

    def handle_entityref(self, name: str) -> None:
        self._add_text(html.unescape(f"&{name};"))

    def handle_charref(self, name: str) -> None:
        self._add_text(html.unescape(f"&#{name};"))

    def parse(self) -> HtmlNode:
        self.feed(self.source)
        self.close()
        self._flush_text()
        return self.root


def walk_nodes(node: HtmlNode):
    for child in node.children:
        if isinstance(child, HtmlNode):
            yield child
            yield from walk_nodes(child)


def descendants(node: HtmlNode, tag: str) -> list[HtmlNode]:
    return [child for child in walk_nodes(node) if child.tag == tag]


def text_content(node: HtmlNode) -> str:
    if node.tag == "BR":
        return "\n"
    if node.tag == "HR":
        return "\n"
    return "".join(
        text_content(child) if isinstance(child, HtmlNode) else child
        for child in node.children
    )


def display_text_content(node: HtmlNode) -> str:
    lines = [""]
    pending_space = False

    def visit(child: HtmlNode | str) -> None:
        nonlocal pending_space
        if isinstance(child, str):
            for character in child:
                if character in " \t\r\n\f":
                    pending_space = True
                    continue
                if pending_space and lines[-1]:
                    lines[-1] += " "
                lines[-1] += character
                pending_space = False
            return
        if child.tag == "BR":
            lines.append("")
            pending_space = False
            return
        for nested in child.children:
            visit(nested)

    visit(node)
    return "\n".join(lines)


def line_break_positions(node: HtmlNode) -> list[int]:
    positions = []
    text_offset = 0

    def visit(child: HtmlNode | str) -> None:
        nonlocal text_offset
        if isinstance(child, str):
            text_offset += len(child)
            return
        if child.tag == "BR":
            positions.append(text_offset)
            text_offset += 1
            return
        for nested in child.children:
            visit(nested)

    visit(node)
    return positions


def collect_between(
    root: HtmlNode, start_node: HtmlNode, stop_node: HtmlNode | None
) -> str:
    capturing = False
    stopped = False
    output: list[str] = []

    def visit(child: HtmlNode | str) -> None:
        nonlocal capturing, stopped
        if stopped:
            return
        if child is start_node:
            capturing = True
            return
        if child is stop_node:
            stopped = True
            return
        if isinstance(child, str):
            if capturing:
                output.append(child)
            return
        if child.tag in {"BR", "HR"}:
            if capturing:
                output.append("\n")
            return
        for nested in child.children:
            visit(nested)

    for child in root.children:
        visit(child)
    return "".join(output)


def collect_after(root: HtmlNode, target: HtmlNode) -> str:
    capturing = False
    output: list[str] = []
    heading_tags = {"H1", "H2", "H3", "H4", "H5", "H6"}

    def visit(child: HtmlNode | str) -> None:
        nonlocal capturing
        if child is target:
            capturing = True
            return
        if isinstance(child, str):
            if capturing:
                output.append(child)
            return
        if child.tag in {"BR", "HR"}:
            if capturing:
                output.append("\n")
            return
        for nested in child.children:
            visit(nested)
        # Keep heading text on its own line instead of running into the note.
        if child.tag in heading_tags and capturing:
            output.append("\n")

    for child in root.children:
        visit(child)
    return "".join(output)


def nodes_after(root: HtmlNode, target: HtmlNode) -> list[HtmlNode]:
    capturing = False
    found: list[HtmlNode] = []

    def visit(child: HtmlNode | str) -> None:
        nonlocal capturing
        if child is target:
            capturing = True
            return
        if isinstance(child, HtmlNode):
            if capturing:
                found.append(child)
            for nested in child.children:
                visit(nested)

    for child in root.children:
        visit(child)
    return found


def parse_source(data: bytes, path: str) -> tuple[str, str, str]:
    override = ENCODING_OVERRIDES.get(path)
    if override:
        return data.decode(override, errors="strict"), override, "candidate"
    try:
        return data.decode("utf-8", errors="strict"), "utf-8", "verified"
    except UnicodeDecodeError as error:
        raise ImportFailure(f"{path}: strict UTF-8 decoding failed at byte {error.start}.") from error


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def verify_source_tree(
    source_root: Path, manifest_path: Path
) -> tuple[dict[str, tuple[int, str]], dict[str, str]]:
    manifest: dict[str, tuple[int, str]] = {}
    with manifest_path.open("r", encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        required = {"original_path", "bytes", "sha256"}
        if reader.fieldnames is None or not required.issubset(reader.fieldnames):
            raise ImportFailure("Source manifest needs original_path, bytes and sha256.")
        for line, row in enumerate(reader, start=2):
            path = row["original_path"]
            if not path or path in manifest:
                raise ImportFailure(f"Missing or duplicate manifest path on line {line}.")
            source_path = PurePosixPath(path)
            if (
                source_path.is_absolute()
                or "\\" in path
                or any(part in {"", ".", ".."} for part in source_path.parts)
            ):
                raise ImportFailure(f"Unsafe manifest path on line {line}: {path}.")
            try:
                size = int(row["bytes"])
            except (TypeError, ValueError) as error:
                raise ImportFailure(f"Invalid byte count on manifest line {line}.") from error
            digest = row["sha256"]
            if size < 0 or not re.fullmatch(r"[0-9a-fA-F]{64}", digest or ""):
                raise ImportFailure(f"Invalid size or SHA-256 on manifest line {line}.")
            manifest[path] = size, digest.lower()

    source_files = [
        path for path in source_root.rglob("*") if path.is_file() or path.is_symlink()
    ]
    symlinks = [
        path.relative_to(source_root).as_posix()
        for path in source_files
        if path.is_symlink()
    ]
    if symlinks:
        raise ImportFailure(f"Source tree contains symlinks: {sorted(symlinks)[:20]}.")
    actual_paths = {
        path.relative_to(source_root).as_posix()
        for path in source_files
        if path.is_file()
    }
    if actual_paths != set(manifest):
        missing = sorted(set(manifest) - actual_paths)
        extra = sorted(actual_paths - set(manifest))
        raise ImportFailure(
            f"Source tree differs from manifest (missing={missing[:5]}, extra={extra[:5]})."
        )

    asset_hashes: dict[str, str] = {}
    for relative_path, (expected_size, expected_hash) in manifest.items():
        path = source_root / PurePosixPath(relative_path)
        payload = path.read_bytes()
        actual_hash = sha256(payload)
        if len(payload) != expected_size or actual_hash != expected_hash:
            raise ImportFailure(f"Source manifest mismatch: {relative_path}.")
        asset_hashes[relative_path] = actual_hash
    return manifest, asset_hashes


def _field_assertions(
    root: HtmlNode,
    source_path: str,
    source_sha256: str,
    exclude_ids: set[int] | None = None,
) -> list[dict[str, object]]:
    excluded = exclude_ids or set()
    assertions = []
    for node in walk_nodes(root):
        if node.tag not in CUSTOM_TAGS or id(node) in excluded:
            continue
        assertions.append(
            {
                "tag": node.tag,
                "value": text_content(node),
                "source_path": source_path,
                "source_sha256": source_sha256,
                "offset_unit": "unicode-code-points",
                "start_offset": node.start_offset,
                "end_offset": node.end_offset,
            }
        )
    return assertions


_PERIOD_PARTS = (
    (re.compile(r"(?:første|forste|først på|tidleg|tidlig)\w*\s+(?:del|halv\w*)?\s*(?:av|på)?", re.I), 0, 49),
    (re.compile(r"(?:siste|sist|andre|seinare|senere)\s+halv\w*", re.I), 50, 99),
    (re.compile(r"slutten\s+av", re.I), None, None),
)


def _date_interpretation(raw_date: str | None) -> dict[str, object] | None:
    """Derive a searchable year span from a raw DATO value.

    The raw value is never changed; the result records how it was read so the
    interface can show both. Values without a year stay uninterpreted.
    """
    if not raw_date:
        return None
    value = raw_date.strip().strip(",").strip()
    # Historic Swedish-style ö and an "l" typed for "1" before three digits.
    normalised = value.replace("ö", "ø").replace("Ö", "Ø")
    normalised = re.sub(r"(?<![\w])l(?=\d{3}\b)", "1", normalised)
    folded = normalised.casefold()
    if not re.search(r"\d", folded):
        return None

    uncertain = "?" in folded or bool(re.search(r"\b(?:trolig|truleg|ventelig)\b", folded))
    if re.search(r"\b(?:ca\.?|c\.|ikring|omkring)\s*\d", folded):
        qualifier = "circa"
    elif re.search(r"(?:\bfør\b|<)\s*\d", folded):
        qualifier = "before"
    elif re.search(r"\b(?:etter|fra|frå)\s+\d", folded):
        qualifier = "after"
    elif re.search(r"\b(?:eller|el\.)\b", folded):
        qualifier = "alternatives"
    else:
        qualifier = "uncertain" if uncertain else "stated"

    spans: list[tuple[int, int]] = []

    # Centuries ("1600-tallet") with an optional part ("første del av").
    for match in re.finditer(r"(\d{2})00\s*-?\s*(?:talet|tallet)", folded):
        century = int(match.group(1)) * 100
        prefix = folded[: match.start()]
        first, last = 0, 99
        for pattern, part_start, part_end in _PERIOD_PARTS:
            if part_start is not None and pattern.search(prefix):
                first, last = part_start, part_end
                break
        spans.append((century + first, century + last))
    folded = re.sub(r"\d{2}00\s*-?\s*(?:talet|tallet)", " ", folded)

    # Decades ("1850-åra", "1840-aarene", "180-årene").
    for match in re.finditer(r"(\d{3,4})\s*-?\s*(?:åra|årene|aara|aarene|talet|tallet|s)\b", folded):
        digits = match.group(1)
        decade = int(digits) * 10 if len(digits) == 3 else int(digits) // 10 * 10
        start = decade
        if re.search(r"slutten\s+av\s*$", folded[: match.start()]):
            start = decade + 5
        spans.append((start, decade + 9))
    folded = re.sub(r"(\d{3,4})\s*-?\s*(?:åra|årene|aara|aarene|talet|tallet|s)\b", " ", folded)

    # Ranges ("1894 - 95", "1921-23", "1892/93").
    for match in re.finditer(r"(?<!\d)(\d{4})\s*[-–/]\s*(\d{2}|\d{4})(?!\d)", folded):
        start = int(match.group(1))
        end_text = match.group(2)
        end = int(end_text) if len(end_text) == 4 else start // 100 * 100 + int(end_text)
        if end < start:
            end += 100
        spans.append((start, end))
    folded = re.sub(r"(?<!\d)(\d{4})\s*[-–/]\s*(\d{2}|\d{4})(?!\d)", " ", folded)

    # Single years, including day/month prefixes ("25/5-1913", "jan. 1922").
    for match in re.finditer(r"(?<!\d)(\d{4})(?!\d)", folded):
        year = int(match.group(1))
        spans.append((year, year))

    # Partial years ("190?") cover their decade.
    if not spans:
        partial = re.fullmatch(r"\(?(\d{3})\?\)?", folded.strip())
        if partial:
            decade = int(partial.group(1)) * 10
            spans.append((decade, decade + 9))
            qualifier = "uncertain"

    spans = [span for span in spans if 1000 <= span[0] <= span[1] <= 2100]
    if not spans:
        return None
    if qualifier == "before":
        # "før 1850" is read as the preceding decade, never as 1850 itself.
        spans = [(start - 10, start - 1) for start, _ in spans]
    return {
        "raw": raw_date,
        "start": min(span[0] for span in spans),
        "end": max(span[1] for span in spans),
        "spans": [list(span) for span in sorted(set(spans))],
        "qualifier": qualifier,
        "uncertain": uncertain,
        "status": "derived-not-human-reviewed",
    }


def _date_decades(raw_date: str | None) -> list[str]:
    interpretation = _date_interpretation(raw_date)
    if not interpretation:
        return []
    decades: set[int] = set()
    for start, end in interpretation["spans"]:
        decades.update(range(start // 10 * 10, end // 10 * 10 + 1, 10))
    return [f"{decade}-åra" for decade in sorted(decades)]


def _variant_files(source_root: Path) -> list[tuple[str, re.Match[str]]]:
    base = source_root / ARCHIVE_ROOT
    found: list[tuple[str, re.Match[str]]] = []
    for path in base.joinpath("tekster_html").rglob("*.html"):
        relative = path.relative_to(source_root).as_posix()
        if relative.endswith("_fnote.html"):
            continue
        match = VARIANT_PATTERN.fullmatch(relative.removeprefix(f"{ARCHIVE_ROOT}/"))
        if match:
            found.append((relative, match))
    return sorted(found, key=lambda item: item[0])


def _resolve_local_link(page_path: str, href: str) -> str | None:
    parsed = urlsplit(href)
    if parsed.scheme or parsed.netloc:
        return None
    path = unquote(parsed.path).replace("\\", "/")
    if not path:
        return None
    if path.startswith("/"):
        archive_prefix = f"/{ARCHIVE_ROOT}/"
        if path.startswith(archive_prefix):
            path = path[len(archive_prefix) :]
        else:
            path = path.lstrip("/")
        resolved = posixpath.normpath(f"{ARCHIVE_ROOT}/{path}")
    else:
        resolved = posixpath.normpath(
            posixpath.join(posixpath.dirname(page_path), path)
        )
    if resolved == ".." or resolved.startswith("../"):
        return None
    return resolved


def _list_assertions(
    source_root: Path, record_paths: set[str]
) -> tuple[dict[str, list[dict[str, str]]], dict[str, object]]:
    assertions: dict[str, list[dict[str, str]]] = defaultdict(list)
    unresolved = Counter()
    listing_file_count = 0
    for path in sorted((source_root / ARCHIVE_ROOT / "lister").rglob("*.html")):
        listing_file_count += 1
        relative = path.relative_to(source_root).as_posix()
        raw = path.read_bytes()
        source, _, _ = parse_source(raw, relative)
        parser = SourceHtmlParser(source)
        root = parser.parse()
        headings = descendants(root, "H2")
        page_title = text_content(headings[0]) if headings else ""
        for anchor in descendants(root, "A"):
            href = anchor.attributes.get("href")
            if not href:
                continue
            resolved = _resolve_local_link(relative, href)
            if resolved is None:
                continue
            if resolved not in record_paths:
                if "tekster_html/" in resolved and resolved.endswith(".html"):
                    unresolved[resolved] += 1
                continue
            assertions[resolved].append(
                {
                    "source_path": relative,
                    "href": href,
                    "link_text": text_content(anchor),
                    "page_title": page_title,
                }
            )
    for values in assertions.values():
        values.sort(
            key=lambda item: (
                item["source_path"],
                item["href"],
                item["link_text"],
            )
        )
    return assertions, {
        "listing_file_count": listing_file_count,
        "variant_link_count": sum(map(len, assertions.values())),
        "unresolved_variant_link_count": sum(unresolved.values()),
        "unresolved_variant_link_samples": [
            {"target": path, "count": count}
            for path, count in sorted(unresolved.items())[:50]
        ],
    }


def _parse_variant(
    source_root: Path,
    relative_path: str,
    filename_match: re.Match[str],
    note_path: str,
    hashes: dict[str, str],
    listings: list[dict[str, str]],
) -> tuple[dict[str, object], list[str], list[str]]:
    main_bytes = (source_root / PurePosixPath(relative_path)).read_bytes()
    note_bytes = (source_root / PurePosixPath(note_path)).read_bytes()
    main_text, main_encoding, main_status = parse_source(main_bytes, relative_path)
    note_text, note_encoding, note_status = parse_source(note_bytes, note_path)
    main_parser = SourceHtmlParser(main_text)
    note_parser = SourceHtmlParser(note_text)
    main_root = main_parser.parse()
    note_root = note_parser.parse()
    issues: list[str] = []
    unknown_tags = sorted(
        {
            node.tag
            for root in (main_root, note_root)
            for node in walk_nodes(root)
            if node.tag not in STANDARD_TAGS and node.tag not in CUSTOM_TAGS
        }
    )

    tables = descendants(main_root, "TABLE")
    note_tables = descendants(note_root, "TABLE")
    if not tables or not note_tables:
        issues.append("missing-table")
    main_table = tables[0] if tables else main_root
    note_table = note_tables[0] if note_tables else note_root
    rows = descendants(main_table, "TR") if tables else []
    note_rows = descendants(note_table, "TR") if note_tables else []
    if len(rows) != len(note_rows):
        issues.append("paired-row-count-differs")

    title_nodes = descendants(main_root, "H2")
    title_node = title_nodes[0] if title_nodes else None
    if title_node is None:
        issues.append("missing-title-element")
        title = ""
    else:
        title = text_content(title_node)
        if not title:
            issues.append("empty-title")

    main_header_nodes = descendants(main_root, "TITLE")
    header_title = text_content(main_header_nodes[0]) if main_header_nodes else ""
    header_match = HEADER_PATTERN.search(header_title)
    if not header_match:
        issues.append("missing-tsb-bin-header")
        header_tsb = ""
        bin_raw = ""
    else:
        header_tsb = header_match.group(1)
        bin_raw = header_match.group(2)

    file_tsb = filename_match.group("tsb")
    group = filename_match.group("group").lower()
    if header_tsb.lower() != file_tsb.lower():
        issues.append("filename-header-tsb-mismatch")

    row_descendant_ids = {
        id(descendant)
        for row in rows
        for descendant in (row, *walk_nodes(row))
    }
    metadata_nodes = [
        node
        for node in walk_nodes(main_root)
        if node.tag in METADATA_TAGS
        and id(node) not in row_descendant_ids
    ]
    metadata: dict[str, str | None] = {}
    for field_name in METADATA_TAGS:
        values = [text_content(node) for node in metadata_nodes if node.tag == field_name]
        metadata[field_name] = values[0] if values else None

    note_elements = nodes_after(note_root, note_table)
    note_element_ids = {id(node) for node in note_elements}
    note_custom_nodes = [
        node
        for node in walk_nodes(note_root)
        if node.tag in CUSTOM_TAGS and id(node) in note_element_ids
    ]

    stanzas: list[dict[str, object]] = []
    for row in rows:
        cells = descendants(row, "TD")
        if len(cells) < 2:
            issues.append("row-without-two-cells")
            cells = cells + [HtmlNode("TD", {})] * (2 - len(cells))
        number_nodes = descendants(cells[0], "B")
        number = text_content(number_nodes[0]) if number_nodes else text_content(cells[0])
        stanza_tags = sorted(
            {
                node.tag
                for node in walk_nodes(row)
                if node.tag in CUSTOM_TAGS
            }
        )
        stanzas.append(
            {
                "num": number,
                "text": text_content(cells[1]),
                "displayBreaks": line_break_positions(cells[1]),
                "tags": stanza_tags,
                "locator": {
                    "source_path": relative_path,
                    "source_sha256": hashes[relative_path],
                    "offset_unit": "unicode-code-points",
                    "start_offset": row.start_offset,
                    "end_offset": row.end_offset,
                },
            }
        )

    note_values = {
        tag: [text_content(node) for node in note_custom_nodes if node.tag == tag]
        for tag in sorted(CUSTOM_TAGS)
        if any(node.tag == tag for node in note_custom_nodes)
    }
    note_text_after_table = collect_after(note_root, note_table) if note_tables else ""
    main_fields = _field_assertions(
        main_root,
        relative_path,
        hashes[relative_path],
        exclude_ids=row_descendant_ids,
    )
    note_fields = _field_assertions(
        note_root,
        note_path,
        hashes[note_path],
        exclude_ids={
            id(node)
            for node in walk_nodes(note_root)
            if id(node) not in note_element_ids
        },
    )
    all_fields = main_fields + note_fields

    extra_title_values = note_values.get("OTITTEL", [])
    signatures = note_values.get("SIGNATUR", [])
    first_tr = rows[0] if rows else None
    intro = (
        collect_between(main_root, title_node, first_tr)
        if title_node is not None
        else ""
    )
    match = TABLE_END_PATTERN.search(main_bytes)
    note_match = TABLE_END_PATTERN.search(note_bytes)
    pair_matches = bool(match and note_match and main_bytes[: match.end()] == note_bytes[: note_match.end()])
    if not pair_matches:
        issues.append("paired-content-before-table-end-differs")

    def parse_warnings(parser: SourceHtmlParser, label: str) -> list[str]:
        warnings = []
        if parser.unmatched_end_tags:
            warnings.append(f"{label}: unmatched-end-tags:{len(parser.unmatched_end_tags)}")
        open_tags = [node.tag for node in parser.stack[1:]]
        if open_tags:
            warnings.append(f"{label}: unclosed-tags:{','.join(open_tags[:20])}")
        return warnings

    warning_list = (
        parse_warnings(main_parser, "main")
        + parse_warnings(note_parser, "fnote")
    )
    if warnings := parse_warnings(main_parser, "main"):
        issues.extend(f"parser:{warning}" for warning in warnings)
    if warnings := parse_warnings(note_parser, "fnote"):
        issues.extend(f"parser:{warning}" for warning in warnings)
    markup_repairs = [
        {"source_path": path, **repair}
        for path, parser in ((relative_path, main_parser), (note_path, note_parser))
        for repair in parser.markup_repairs
    ]
    issues.extend(f"repaired-markup:{repair['kind']}" for repair in markup_repairs)

    record = {
        "id": header_tsb.lower() or file_tsb.lower(),
        "bin": bin_raw,
        "title": title,
        "intro": intro,
        "date": metadata["DATO"],
        "collector": metadata["SAMLAR"],
        "person": metadata["KJELDE"],
        "place": metadata["STAD"],
        "signature": signatures[0] if signatures else None,
        "originalTitle": "\n".join(extra_title_values) if extra_title_values else None,
        "note": note_text_after_table,
        "rows": stanzas,
        "path": relative_path,
        "notepath": note_path,
        "sourceAssets": [
            {
                "path": relative_path,
                "sha256": hashes[relative_path],
                "encoding": main_encoding,
                "encoding_status": main_status,
            },
            {
                "path": note_path,
                "sha256": hashes[note_path],
                "encoding": note_encoding,
                "encoding_status": note_status,
            },
        ],
        "headerTitle": header_title,
        "filenameTsb": file_tsb,
        "variantSequence": filename_match.group("sequence"),
        "group": group,
        "dateDecades": _date_decades(metadata["DATO"]),
        "dateInterpretation": _date_interpretation(metadata["DATO"]),
        "fieldAssertions": all_fields,
        "noteFields": note_values,
        "listAssertions": listings,
        "importIssues": sorted(set(issues)),
        "parseWarnings": warning_list,
        "markupRepairs": markup_repairs,
        "pairContentMatches": pair_matches,
        "rawTitleNodePresent": title_node is not None,
    }
    return record, issues, unknown_tags


def build_archive_index(
    source_root: Path,
    manifest_path: Path,
    *,
    expected_variant_count: int | None = 3714,
) -> tuple[dict[str, object], dict[str, object]]:
    manifest, hashes = verify_source_tree(source_root, manifest_path)
    variant_files = _variant_files(source_root)
    if expected_variant_count is not None and len(variant_files) != expected_variant_count:
        raise ImportFailure(
            f"Expected {expected_variant_count} primary variants, found {len(variant_files)}."
        )
    record_paths = {path for path, _ in variant_files}
    listings, listing_report = _list_assertions(source_root, record_paths)
    records: list[dict[str, object]] = []
    issue_counts: Counter[str] = Counter()
    unknown_tag_counts: Counter[str] = Counter()
    markup_repair_counts: Counter[str] = Counter()
    duplicate_bins: Counter[str] = Counter()
    files_with_no_list_link = 0

    for relative_path, filename_match in variant_files:
        note_path = relative_path.removesuffix(".html") + "_fnote.html"
        if note_path not in manifest:
            raise ImportFailure(f"Missing _fnote pair for {relative_path}.")
        record, issues, unknown_tags = _parse_variant(
            source_root,
            relative_path,
            filename_match,
            note_path,
            hashes,
            listings.get(relative_path, []),
        )
        if not record["bin"]:
            raise ImportFailure(f"Missing BIN in source header: {relative_path}.")
        duplicate_bins[str(record["bin"])] += 1
        issue_counts.update(issues)
        unknown_tag_counts.update(unknown_tags)
        markup_repair_counts.update(
            repair["kind"] for repair in record["markupRepairs"]
        )
        if not listings.get(relative_path):
            files_with_no_list_link += 1
        records.append(record)

    duplicates = sorted(value for value, count in duplicate_bins.items() if count > 1)
    if duplicates:
        raise ImportFailure(f"Duplicate BIN identifiers in source collection: {duplicates[:20]}.")

    records.sort(key=lambda record: (str(record["bin"]), str(record["path"])))
    group_counts = Counter(str(record["group"]) for record in records)
    date_values = {record["date"] for record in records}
    place_values = {
        record["place"]
        for record in records
        if record["place"] not in (None, "")
    }
    quality_counts = {
        "empty_title": sum(not record["title"] for record in records),
        "missing_or_empty_date": sum(record["date"] in (None, "") for record in records),
        "missing_or_empty_collector": sum(
            record["collector"] in (None, "") for record in records
        ),
        "missing_or_empty_source_person": sum(
            record["person"] in (None, "") for record in records
        ),
        "missing_or_empty_place": sum(record["place"] in (None, "") for record in records),
        "missing_signature": sum(record["signature"] in (None, "") for record in records),
        "place_uten_lokalitet": sum(
            record["place"] == "uten lokalitet" for record in records
        ),
        "place_uten_lokalisering": sum(
            record["place"] == "uten lokalisering" for record in records
        ),
    }
    statistics = {
        "variantCount": len(records),
        "sourceFileCount": len(manifest),
        "tsbCount": len({str(record["id"]) for record in records}),
        "rawPlaceValueCount": len(place_values),
        "rawDateValueCount": len(date_values),
        "stanzaCount": sum(len(record["rows"]) for record in records),
        "groupCounts": dict(sorted(group_counts.items())),
        "qualityCounts": quality_counts,
    }
    index = {
        "formatVersion": 1,
        "parserVersion": PARSER_VERSION,
        "sourceCollection": "Balladearkivet 1997",
        "sourceManifest": {
            "path": manifest_path.name,
            "fileCount": len(manifest),
            "totalBytes": sum(size for size, _ in manifest.values()),
            "sha256": sha256(manifest_path.read_bytes()),
        },
        "statistics": statistics,
        "records": records,
    }
    report = {
        "parser_version": PARSER_VERSION,
        "source_file_count": len(manifest),
        "source_bytes": sum(size for size, _ in manifest.values()),
        "variant_count": len(records),
        "paired_fnote_count": sum(
            1 for record in records if record["notepath"]
        ),
        "unique_bin_count": len(duplicate_bins),
        "unique_tsb_count": len({str(record["id"]) for record in records}),
        "records_without_list_links": files_with_no_list_link,
        "pair_pre_table_mismatch_count": issue_counts[
            "paired-content-before-table-end-differs"
        ],
        "quality_counts": quality_counts,
        "group_counts": dict(sorted(group_counts.items())),
        "raw_place_value_count": len(place_values),
        "raw_date_value_count": len(date_values),
        "stanza_count": statistics["stanzaCount"],
        "issues": dict(sorted(issue_counts.items())),
        "unknown_tag_counts": dict(sorted(unknown_tag_counts.items())),
        "markup_repair_counts": dict(sorted(markup_repair_counts.items())),
        "listing_indexes": listing_report,
        "encoding_overrides": dict(sorted(ENCODING_OVERRIDES.items())),
    }
    return index, report


def _atomic_write(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        dir=path.parent, prefix=f".{path.name}.", delete=False
    ) as temporary:
        temporary.write(payload)
        temporary_path = Path(temporary.name)
    os.replace(temporary_path, path)


def serialize_index(index: dict[str, object]) -> bytes:
    serialized = json.dumps(
        index,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return f"window.archiveDataset = {serialized};\n".encode("utf-8")


def _print_report(report: dict[str, object]) -> None:
    print("Source integrity: verified against source-manifest.csv")
    for key in (
        "source_file_count",
        "source_bytes",
        "variant_count",
        "paired_fnote_count",
        "unique_bin_count",
        "unique_tsb_count",
        "records_without_list_links",
        "pair_pre_table_mismatch_count",
        "raw_place_value_count",
        "raw_date_value_count",
        "stanza_count",
    ):
        print(f"{key.replace('_', ' ').title()}: {report[key]}")
    print(
        "Field quality: "
        + json.dumps(report["quality_counts"], ensure_ascii=False, sort_keys=True)
    )
    print(f"Import issues: {json.dumps(report['issues'], ensure_ascii=False, sort_keys=True)}")
    print(
        "Unknown tags: "
        + json.dumps(report["unknown_tag_counts"], ensure_ascii=False, sort_keys=True)
    )
    print(
        "Markup repairs (derived text only): "
        + json.dumps(report["markup_repair_counts"], ensure_ascii=False, sort_keys=True)
    )
    print(
        "Listing index: "
        + json.dumps(report["listing_indexes"], ensure_ascii=False, sort_keys=True)
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build a deterministic local UI index from the preserved archive."
    )
    parser.add_argument("--source-root", type=Path, default=Path("data/source"))
    parser.add_argument("--manifest", type=Path, default=Path("source-manifest.csv"))
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("data/derived/archive-data.js"),
    )
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--dry-run", action="store_true")
    operation.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    try:
        index, report = build_archive_index(args.source_root, args.manifest)
        _print_report(report)
        if args.apply:
            _atomic_write(args.output, serialize_index(index))
            report_path = args.output.with_name("import-report.json")
            _atomic_write(
                report_path,
                (
                    json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2)
                    + "\n"
                ).encode("utf-8"),
            )
            print(f"Applied local browse index: {args.output}")
            print(f"Import report: {report_path}")
    except (OSError, UnicodeError, csv.Error, ImportFailure, ValueError) as error:
        print(f"Import failed: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
