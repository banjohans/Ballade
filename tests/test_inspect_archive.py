import csv
import hashlib
import tempfile
import unittest
import warnings
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from tools.inspect_archive import inspect_archive


class InspectArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp_dir.name)
        self.archive_path = self.directory / "source.zip"
        self.manifest_path = self.directory / "manifest.csv"

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_fixture(self, entries, manifest_entries=None):
        with ZipFile(self.archive_path, "w", compression=ZIP_DEFLATED) as archive:
            for name, content in entries:
                archive.writestr(name, content)
        expected = manifest_entries if manifest_entries is not None else entries
        with self.manifest_path.open("w", encoding="utf-8", newline="") as output:
            writer = csv.writer(output)
            writer.writerow(("original_path", "bytes", "sha256"))
            for name, content in expected:
                writer.writerow((name, len(content), hashlib.sha256(content).hexdigest()))

    def test_accepts_matching_archive_and_manifest(self):
        self.write_fixture(
            [
                ("archive/a.html", b"<p>source</p>"),
                ("archive/list/0", b"list"),
            ]
        )

        report = inspect_archive(self.archive_path, self.manifest_path)

        self.assertTrue(report.verified)
        self.assertEqual(report.file_count, 2)
        self.assertEqual(report.mismatches, [])

    def test_reports_content_mismatch_without_extraction(self):
        self.write_fixture(
            [("archive/a.html", b"changed")],
            [("archive/a.html", b"original")],
        )

        report = inspect_archive(self.archive_path, self.manifest_path)

        self.assertFalse(report.verified)
        self.assertTrue(any("SHA-256 mismatch" in item for item in report.mismatches))

    def test_rejects_unsafe_paths(self):
        self.write_fixture([("../outside.html", b"source")])

        report = inspect_archive(self.archive_path, self.manifest_path)

        self.assertFalse(report.verified)
        self.assertEqual(report.unsafe_paths, ["../outside.html"])

    def test_rejects_duplicate_zip_paths(self):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            self.write_fixture(
                [
                    ("archive/a.html", b"first"),
                    ("archive/a.html", b"second"),
                ],
                [("archive/a.html", b"first")],
            )

        report = inspect_archive(self.archive_path, self.manifest_path)

        self.assertFalse(report.verified)
        self.assertEqual(report.duplicate_paths, ["archive/a.html"])

    def test_checks_expected_container_checksum(self):
        self.write_fixture([("archive/a.html", b"source")])

        report = inspect_archive(
            self.archive_path, self.manifest_path, "0" * 64
        )

        self.assertFalse(report.verified)
        self.assertFalse(report.archive_checksum_matches)


if __name__ == "__main__":
    unittest.main()
