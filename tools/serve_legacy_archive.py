#!/usr/bin/env python3
"""Serve the preserved legacy site on loopback with active content disabled."""

from __future__ import annotations

import argparse
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


PROJECT_ROOT = Path(__file__).resolve().parent.parent
SOURCE_ROOT = (PROJECT_ROOT / "data/source/balladearkivet").resolve()
MODERN_FILES = {
    "index.html",
    "assets/css/base.css",
    "assets/css/archive.css",
    "assets/js/archive-shell.js",
    "assets/js/app.js",
    "data/derived/archive-data.js",
    "data/derived/area-index.js",
}
# These are documented Windows-1252 candidates, not a final encoding ruling.
LEGACY_ENCODINGS = {
    "om_ballpro/balpro.html": "windows-1252",
    "ballader_om_ball_eng/om_ballader_eng.html": "windows-1252",
}


class IsolatedArchiveHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PROJECT_ROOT), **kwargs)

    def end_headers(self):
        if urlsplit(self.path).path.startswith("/legacy/"):
            policy = (
                "default-src 'self'; img-src 'self' data:; "
                "style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
                "script-src 'none'; connect-src 'none'; object-src 'none'; "
                "form-action 'none'; base-uri 'self'"
            )
        else:
            policy = (
                "default-src 'self'; img-src 'self' data: blob: https:; "
                "style-src 'self' 'unsafe-inline' https:; "
                "font-src 'self' data: https:; "
                "script-src 'self' 'unsafe-inline' https://unpkg.com; "
                "worker-src 'self' blob:; "
                "connect-src 'self' https:; "
                "frame-src 'self'; object-src 'none'; form-action 'none'; base-uri 'self'"
            )
        self.send_header("Content-Security-Policy", policy)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def guess_type(self, path: str) -> str:
        content_type = super().guess_type(path)
        if Path(path).suffix.lower() not in {".htm", ".html"}:
            return content_type
        requested = unquote(urlsplit(self.path).path)
        if not requested.startswith("/legacy/"):
            return content_type
        try:
            relative_path = Path(path).resolve().relative_to(SOURCE_ROOT).as_posix()
        except ValueError:
            return content_type
        encoding = LEGACY_ENCODINGS.get(relative_path, "utf-8")
        return f"text/html; charset={encoding}"

    def translate_path(self, path: str) -> str:
        requested = unquote(urlsplit(path).path)
        if "\\" in requested or "\x00" in requested:
            return str(SOURCE_ROOT / "__invalid_path__")
        if requested == "/":
            return str(PROJECT_ROOT / "index.html")
        if requested.startswith("/legacy/"):
            parts = requested[len("/legacy/") :].split("/")
            if ".." in parts:
                return str(SOURCE_ROOT / "__invalid_path__")
            components = [part for part in parts if part not in {"", "."}]
            resolved = SOURCE_ROOT.joinpath(*components).resolve()
            if not resolved.is_relative_to(SOURCE_ROOT):
                return str(SOURCE_ROOT / "__invalid_path__")
            return str(resolved)

        relative = requested.lstrip("/")
        if relative not in MODERN_FILES:
            return str(PROJECT_ROOT / "__invalid_path__")
        resolved = (PROJECT_ROOT / relative).resolve()
        if not resolved.is_relative_to(PROJECT_ROOT):
            return str(PROJECT_ROOT / "__invalid_path__")
        return str(resolved)

    def list_directory(self, path: str):
        self.send_error(HTTPStatus.FORBIDDEN, "Directory listing is disabled.")
        return None


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Serve the modern archive and isolated original site on loopback."
    )
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("--port must be between 1024 and 65535.")
    if not (SOURCE_ROOT / "arkiv.html").is_file():
        parser.error(
            "The extracted source archive is missing. Verify and extract it to data/source first."
        )
    missing_modern_files = [
        path for path in MODERN_FILES if not (PROJECT_ROOT / path).is_file()
    ]
    if missing_modern_files:
        parser.error(
            "The modern archive is incomplete: " + ", ".join(sorted(missing_modern_files))
        )

    server = ThreadingHTTPServer(("127.0.0.1", args.port), IsolatedArchiveHandler)
    print(f"Serving Balladearkivet at http://127.0.0.1:{args.port}/")
    print("Original pages are available under /legacy/ with scripts and forms disabled.")
    print("The server is loopback-only; press Ctrl-C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
