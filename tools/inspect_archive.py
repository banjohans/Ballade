#!/usr/bin/env python3
"""Verify an archive against its SHA-256 manifest without extracting files."""

from __future__ import annotations

import argparse
import csv
import hashlib
import lzma
import re
import stat
import sys
import zlib
from collections import Counter
from dataclasses import asdict, dataclass, field
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile, is_zipfile


@dataclass
class InspectionReport:
    archive_sha256: str
    entry_count: int
    file_count: int
    directory_count: int
    uncompressed_bytes: int
    manifest_count: int
    path_set_matches: bool = False
    missing_paths: list[str] = field(default_factory=list)
    extra_paths: list[str] = field(default_factory=list)
    mismatches: list[str] = field(default_factory=list)
    duplicate_paths: list[str] = field(default_factory=list)
    unsafe_paths: list[str] = field(default_factory=list)
    symlink_paths: list[str] = field(default_factory=list)
    encrypted_paths: list[str] = field(default_factory=list)
    read_errors: list[str] = field(default_factory=list)
    expected_archive_sha256: str | None = None
    archive_checksum_matches: bool | None = None

    @property
    def verified(self) -> bool:
        return (
            self.path_set_matches
            and not self.missing_paths
            and not self.extra_paths
            and not self.mismatches
            and not self.duplicate_paths
            and not self.unsafe_paths
            and not self.symlink_paths
            and not self.encrypted_paths
            and not self.read_errors
            and self.archive_checksum_matches is not False
        )


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def _load_manifest(path: Path) -> dict[str, tuple[int, str]]:
    manifest: dict[str, tuple[int, str]] = {}
    with path.open("r", encoding="utf-8", newline="") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames is None or not {
            "original_path",
            "bytes",
            "sha256",
        }.issubset(reader.fieldnames):
            raise ValueError("Manifest needs original_path, bytes and sha256 columns.")
        for line_number, row in enumerate(reader, start=2):
            name = row["original_path"]
            if not name or name in manifest:
                raise ValueError(f"Missing or duplicate manifest path on line {line_number}.")
            try:
                size = int(row["bytes"])
            except (TypeError, ValueError) as error:
                raise ValueError(f"Invalid byte count on line {line_number}.") from error
            digest = row["sha256"]
            if size < 0 or not re.fullmatch(r"[0-9a-fA-F]{64}", digest or ""):
                raise ValueError(f"Invalid size or SHA-256 on line {line_number}.")
            manifest[name] = (size, digest.lower())
    return manifest


def _safe_zip_path(name: str) -> bool:
    if not name or "\x00" in name or "\\" in name or name.startswith("/"):
        return False
    parts = name.split("/")
    if parts[-1] == "":
        parts.pop()
    return bool(parts) and all(part not in {"", ".", ".."} for part in parts)


def inspect_archive(
    archive_path: Path,
    manifest_path: Path,
    expected_archive_sha256: str | None = None,
) -> InspectionReport:
    """Hash every safe file in a ZIP and compare its path, size and digest."""
    archive_digest = _sha256_file(archive_path)
    if expected_archive_sha256 is not None and not re.fullmatch(
        r"[0-9a-fA-F]{64}", expected_archive_sha256
    ):
        raise ValueError("Expected archive SHA-256 must contain 64 hexadecimal characters.")
    manifest = _load_manifest(manifest_path)
    report = InspectionReport(
        archive_sha256=archive_digest,
        entry_count=0,
        file_count=0,
        directory_count=0,
        uncompressed_bytes=0,
        manifest_count=len(manifest),
        expected_archive_sha256=expected_archive_sha256.lower()
        if expected_archive_sha256
        else None,
        archive_checksum_matches=(
            archive_digest.lower() == expected_archive_sha256.lower()
            if expected_archive_sha256
            else None
        ),
    )
    if not is_zipfile(archive_path):
        raise BadZipFile(f"Not a ZIP archive: {archive_path}")

    with ZipFile(archive_path) as archive:
        entries = archive.infolist()
        report.entry_count = len(entries)
        report.directory_count = sum(entry.is_dir() for entry in entries)
        files = [entry for entry in entries if not entry.is_dir()]
        report.file_count = len(files)
        report.uncompressed_bytes = sum(entry.file_size for entry in files)

        name_counts = Counter(entry.filename for entry in entries)
        report.duplicate_paths = sorted(
            name for name, count in name_counts.items() if count > 1
        )
        report.unsafe_paths = sorted(
            {entry.filename for entry in entries if not _safe_zip_path(entry.filename)}
        )
        report.symlink_paths = sorted(
            {
                entry.filename
                for entry in entries
                if stat.S_ISLNK(entry.external_attr >> 16)
            }
        )
        report.encrypted_paths = sorted(
            {entry.filename for entry in files if entry.flag_bits & 0x1}
        )

        archive_paths = {entry.filename for entry in files}
        manifest_paths = set(manifest)
        report.path_set_matches = archive_paths == manifest_paths
        report.missing_paths = sorted(manifest_paths - archive_paths)
        report.extra_paths = sorted(archive_paths - manifest_paths)

        blocked = (
            set(report.duplicate_paths)
            | set(report.unsafe_paths)
            | set(report.symlink_paths)
            | set(report.encrypted_paths)
        )
        for entry in files:
            name = entry.filename
            if name in blocked:
                continue
            expected = manifest.get(name)
            if expected is not None and entry.file_size != expected[0]:
                report.mismatches.append(
                    f"{name}: declared size {entry.file_size}, expected {expected[0]}"
                )
            try:
                digest = hashlib.sha256()
                actual_size = 0
                with archive.open(entry) as source:
                    while chunk := source.read(1024 * 1024):
                        digest.update(chunk)
                        actual_size += len(chunk)
                if expected is not None:
                    if actual_size != expected[0]:
                        report.mismatches.append(
                            f"{name}: read size {actual_size}, expected {expected[0]}"
                        )
                    if digest.hexdigest() != expected[1]:
                        report.mismatches.append(f"{name}: SHA-256 mismatch")
            except (
                BadZipFile,
                EOFError,
                NotImplementedError,
                OSError,
                RuntimeError,
                lzma.LZMAError,
                zlib.error,
            ) as error:
                report.read_errors.append(f"{name}: {type(error).__name__}: {error}")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only ZIP path, CRC and SHA-256 manifest verifier."
    )
    parser.add_argument("archive", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument(
        "--expected-archive-sha256",
        help="Also verify the SHA-256 of the ZIP container itself.",
    )
    args = parser.parse_args(argv)
    try:
        report = inspect_archive(
            args.archive, args.manifest, args.expected_archive_sha256
        )
    except (OSError, ValueError, BadZipFile, csv.Error) as error:
        print(f"Inspection failed: {error}", file=sys.stderr)
        return 2

    print(f"Verified: {report.verified}")
    print(f"Archive SHA-256: {report.archive_sha256}")
    if report.expected_archive_sha256:
        print(f"Expected archive checksum matches: {report.archive_checksum_matches}")
    print(
        f"ZIP entries: {report.entry_count} "
        f"({report.file_count} files, {report.directory_count} directories)"
    )
    print(f"Uncompressed bytes: {report.uncompressed_bytes}")
    print(
        f"Manifest files: {report.manifest_count}; "
        f"path set matches: {report.path_set_matches}"
    )
    for label in (
        "missing_paths",
        "extra_paths",
        "mismatches",
        "duplicate_paths",
        "unsafe_paths",
        "symlink_paths",
        "encrypted_paths",
        "read_errors",
    ):
        values = getattr(report, label)
        if values:
            print(f"{label.replace('_', ' ').title()}:")
            for value in values[:20]:
                print(f"  {value}")
            if len(values) > 20:
                print(f"  … and {len(values) - 20} more")
    return 0 if report.verified else 1


if __name__ == "__main__":
    raise SystemExit(main())
