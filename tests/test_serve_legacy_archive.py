import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import serve_legacy_archive


class ServeLegacyArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.project_root = Path(self.temp_dir.name).resolve()
        self.source_root = self.project_root / "source"
        self.source_root.mkdir()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_serves_only_allowlisted_modern_files_and_legacy_source(self):
        (self.project_root / "index.html").write_text("modern", encoding="utf-8")
        (self.project_root / "README.md").write_text("private", encoding="utf-8")
        legacy_page = self.source_root / "arkiv.html"
        legacy_page.write_text("original", encoding="utf-8")
        handler = object.__new__(serve_legacy_archive.IsolatedArchiveHandler)

        with (
            patch.object(serve_legacy_archive, "PROJECT_ROOT", self.project_root),
            patch.object(serve_legacy_archive, "SOURCE_ROOT", self.source_root),
        ):
            self.assertEqual(
                handler.translate_path("/"),
                str(self.project_root / "index.html"),
            )
            self.assertEqual(
                handler.translate_path("/legacy/arkiv.html"),
                str(legacy_page),
            )
            self.assertTrue(
                handler.translate_path("/README.md").endswith("__invalid_path__")
            )

    def test_rejects_legacy_path_traversal(self):
        handler = object.__new__(serve_legacy_archive.IsolatedArchiveHandler)

        with patch.object(serve_legacy_archive, "SOURCE_ROOT", self.source_root):
            rejected = handler.translate_path("/legacy/%2e%2e/README.md")

        self.assertEqual(rejected, str(self.source_root / "__invalid_path__"))


if __name__ == "__main__":
    unittest.main()
