import csv
import hashlib
import tempfile
import unittest
from pathlib import Path

from tools.import_archive import (
    ImportFailure,
    _date_decades,
    _date_interpretation,
    build_archive_index,
    descendants,
    display_text_content,
    line_break_positions,
    serialize_index,
    SourceHtmlParser,
    text_content,
)


class ImportArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.source_root = self.root / "source"
        self.archive_root = self.source_root / "balladearkivet"
        self.main_path = (
            self.archive_root / "tekster_html" / "a" / "a004_001.html"
        )
        self.note_path = self.main_path.with_name("a004_001_fnote.html")
        self.list_path = (
            self.archive_root / "lister" / "alfa_titler" / "tittel_1.html"
        )
        self.manifest_path = self.root / "source-manifest.csv"

        self.main = (
            "<HTML><HEAD><TITLE>Balladeoppskrift (TSB: a004, BIN: 0001)"
            "</TITLE></HEAD><BODY><TABLE><P>[BIN: 0001]<H2>Ridder Stig</H2>"
            "Oppskrift <DATO>1840-åra</DATO> av <SAMLAR>Landstad</SAMLAR>, "
            "<KJELDE>ukjend songar</KJELDE>, <STAD>Telemark</STAD>."
            "<TR><TD><B>1.</B></TD><TD>Fyrste line<BR>Andre &amp; line "
            "<NAMN>Kirstin</NAMN></TD></TR></TABLE></BODY></HTML>"
        ).encode("utf-8")
        common = self.main.split(b"</TABLE>", maxsplit=1)[0] + b"</TABLE>"
        self.note = (
            common
            + b"<H2>Ekstra opplysninger</H2><SIGNATUR>NFS test 1</SIGNATUR>"
            + b"<OTITTEL>Ridder Stig.</OTITTEL></BODY></HTML>"
        )
        self.listing = (
            b"<HTML><BODY><H2>Ridder Stig</H2><A "
            b'HREF="../../tekster_html/a/a004_001.html">variant 1:</A>'
            b"</BODY></HTML>"
        )
        self._write_sources()

    def tearDown(self):
        self.temp_dir.cleanup()

    def _write_sources(self):
        for path, content in (
            (self.main_path, self.main),
            (self.note_path, self.note),
            (self.list_path, self.listing),
        ):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        with self.manifest_path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(("original_path", "bytes", "sha256"))
            for path, content in (
                (self.main_path, self.main),
                (self.note_path, self.note),
                (self.list_path, self.listing),
            ):
                writer.writerow(
                    (
                        path.relative_to(self.source_root).as_posix(),
                        len(content),
                        hashlib.sha256(content).hexdigest(),
                    )
                )

    def test_import_preserves_identifiers_lines_notes_and_provenance(self):
        index, report = build_archive_index(
            self.source_root, self.manifest_path, expected_variant_count=1
        )

        record = index["records"][0]
        self.assertEqual(record["bin"], "0001")
        self.assertEqual(record["id"], "a004")
        self.assertEqual(record["title"], "Ridder Stig")
        self.assertEqual(record["date"], "1840-åra")
        self.assertEqual(record["place"], "Telemark")
        self.assertEqual(record["dateDecades"], ["1840-åra"])
        self.assertIn("Fyrste line\nAndre & line", record["rows"][0]["text"])
        self.assertEqual(record["signature"], "NFS test 1")
        self.assertEqual(record["originalTitle"], "Ridder Stig.")
        self.assertIn("Ekstra opplysninger\n", record["note"])
        self.assertEqual(len(record["sourceAssets"]), 2)
        self.assertEqual(len(record["listAssertions"]), 1)
        self.assertEqual(report["variant_count"], 1)
        self.assertEqual(report["records_without_list_links"], 0)
        self.assertTrue(record["pairContentMatches"])

    def test_display_text_preserves_stanza_breaks_without_html_whitespace_noise(self):
        self.main = self.main.replace(
            b"<TD>Fyrste line<BR>Andre &amp; line "
            b"<NAMN>Kirstin</NAMN></TD></TR>",
            b"<TD>  Fyrste line<BR>Andre &amp; line "
            b"<NAMN>Kirstin</NAMN><REFRENG> Omkvede</REFRENG></TD></TR>"
            b"<TR><TD><B>2.</B></TD><TD>\r\nSiste line<BR>"
            b"\n siste vers.\t\r\n</TD></TR>",
        )
        common = self.main.split(b"</TABLE>", maxsplit=1)[0] + b"</TABLE>"
        self.note = (
            common
            + b"<H2>Ekstra opplysninger</H2><SIGNATUR>NFS test 1</SIGNATUR>"
            + b"<OTITTEL>Ridder Stig.</OTITTEL></BODY></HTML>"
        )
        self._write_sources()

        index, _ = build_archive_index(
            self.source_root, self.manifest_path, expected_variant_count=1
        )

        first, last = index["records"][0]["rows"]
        self.assertTrue(first["text"].startswith("  Fyrste line"))
        first_sample_cell = descendants(
            SourceHtmlParser(
                "<TD>  Fyrste line<BR>Andre &amp; line "
                "<NAMN>Kirstin</NAMN><REFRENG> Omkvede</REFRENG></TD>"
            ).parse(),
            "TD",
        )[0]
        self.assertEqual(
            display_text_content(first_sample_cell),
            "Fyrste line\nAndre & line Kirstin Omkvede",
        )
        self.assertIn("REFRENG", first["tags"])
        self.assertNotIn("note", first)
        self.assertEqual(first["displayBreaks"], [13])
        self.assertTrue(last["text"].startswith("\r\nSiste line"))
        last_sample_cell = descendants(
            SourceHtmlParser("<TD>\r\nSiste line<BR>\n siste vers.\t\r\n</TD>").parse(),
            "TD",
        )[0]
        self.assertEqual(
            display_text_content(last_sample_cell),
            "Siste line\nsiste vers.",
        )
        self.assertEqual(line_break_positions(last_sample_cell), [12])

        parsed = SourceHtmlParser("<TD>  Første<BR>\n siste  </TD>").parse()
        cell = descendants(parsed, "TD")[0]
        self.assertEqual(text_content(cell), "  Første\n\n siste  ")
        self.assertEqual(display_text_content(cell), "Første\nsiste")

    def test_malformed_archive_tags_are_removed_from_text_and_logged(self):
        source = (
            "<TD><NAMN>Veneros' /NAMN>han tener<BR>"
            "<NAMN>David /NAMN> saa<BR>"
            "i NAMN>Samsøy</NAMN> -<BR>"
            "<BR> < NAMN>Kaare´</NAMN> fe<BR>"
            "dei <NAMN> <Julands/NAMN> Hestanne<BR>"
            "<Kúng Nikelús går<BR>i vintranne<BR>"
            "dei tore->/REFRENG></TD>"
        )
        parser = SourceHtmlParser(source)
        cell = descendants(parser.parse(), "TD")[0]

        self.assertEqual(
            display_text_content(cell),
            "Veneros' han tener\nDavid saa\ni Samsøy -\n\nKaare´ fe\n"
            "dei Julands Hestanne\nKúng Nikelús går\ni vintranne\ndei tore-",
        )
        self.assertEqual(
            [text_content(node) for node in descendants(cell, "NAMN")],
            ["Veneros' ", "David", "Samsøy", "Kaare´", " Julands"],
        )
        self.assertEqual(parser.unmatched_end_tags, ["REFRENG"])
        for repair in parser.markup_repairs:
            offset = repair["offset"]
            self.assertEqual(
                source[offset : offset + len(repair["sourceText"])],
                repair["sourceText"],
            )
        self.assertEqual(
            [repair["kind"] for repair in parser.markup_repairs].count(
                "stray-less-than"
            ),
            2,
        )
        self.assertEqual(
            SourceHtmlParser("<TEKST>x</TEKST>").parse().children[0].tag, "TEKST"
        )
        tail = SourceHtmlParser("<HTML><BODY>Note.\r\n</BODY>\r\n</HTML\r\n")
        tail.parse()
        self.assertEqual(
            [(repair["kind"], repair["tag"]) for repair in tail.markup_repairs],
            [("malformed-end-tag", "HTML")],
        )
        self.assertEqual([node.tag for node in tail.stack[1:]], [])

    def test_build_output_is_deterministic(self):
        first, _ = build_archive_index(
            self.source_root, self.manifest_path, expected_variant_count=1
        )
        second, _ = build_archive_index(
            self.source_root, self.manifest_path, expected_variant_count=1
        )

        self.assertEqual(serialize_index(first), serialize_index(second))

    def test_blank_recipe_title_keeps_list_title_as_a_separate_assertion(self):
        self.main = self.main.replace(b"<H2>Ridder Stig</H2>", b"<H2></H2>")
        common = self.main.split(b"</TABLE>", maxsplit=1)[0] + b"</TABLE>"
        self.note = (
            common
            + b"<H2>Ekstra opplysninger</H2><SIGNATUR>NFS test 1</SIGNATUR>"
            + b"<OTITTEL>Ridder Stig.</OTITTEL></BODY></HTML>"
        )
        self._write_sources()

        index, _ = build_archive_index(
            self.source_root, self.manifest_path, expected_variant_count=1
        )

        record = index["records"][0]
        self.assertEqual(record["title"], "")
        self.assertEqual(record["listAssertions"][0]["page_title"], "Ridder Stig")

    def test_rejects_source_changed_since_manifest(self):
        self.main_path.write_bytes(self.main + b"changed")

        with self.assertRaises(ImportFailure):
            build_archive_index(
                self.source_root, self.manifest_path, expected_variant_count=1
            )

    def test_dates_are_only_bucketed_when_the_source_form_is_clear(self):
        self.assertEqual(_date_decades("1894 - 95"), ["1890-åra"])
        self.assertEqual(_date_decades("1840-årene"), ["1840-åra"])
        self.assertEqual(_date_decades("1870-tallet"), ["1870-åra"])
        self.assertEqual(_date_decades("1892/93"), ["1890-åra"])
        self.assertEqual(_date_decades("første del av 1900-talet"), ["1900-åra", "1910-åra", "1920-åra", "1930-åra", "1940-åra"])
        self.assertEqual(_date_decades("udatert"), [])
        self.assertEqual(_date_decades("jan. 1922"), ["1920-åra"])
        self.assertEqual(_date_decades("1856 eller 1857"), ["1850-åra"])
        self.assertEqual(_date_decades("1907 og 1913"), ["1900-åra", "1910-åra"])
        self.assertEqual(_date_decades("før 1850"), ["1840-åra"])
        self.assertEqual(_date_decades("slutten av 1850-åra"), ["1850-åra"])
        self.assertEqual(_date_decades("Rikard Berge/Nikka Vonen"), [])
        circa = _date_interpretation("ca. 1850")
        self.assertEqual((circa["start"], circa["end"], circa["qualifier"]), (1850, 1850, "circa"))
        self.assertEqual(circa["raw"], "ca. 1850")


if __name__ == "__main__":
    unittest.main()
