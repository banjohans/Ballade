import unittest

from tools.build_area_index import resolve_place, source_terms

MUNICIPALITIES = {
    "tokke": [{"name": "Tokke", "number": "4034", "county": "Telemark"}],
    "kviteseid": [{"name": "Kviteseid", "number": "4032", "county": "Telemark"}],
    "gol": [{"name": "Gol", "number": "3324", "county": "Buskerud"}],
    "bø": [{"name": "Bø", "number": "1867", "county": "Nordland"}],
    "bykle": [{"name": "Bykle", "number": "4222", "county": "Agder"}],
    "valle": [{"name": "Valle", "number": "4221", "county": "Agder"}],
    "våler": [
        {"name": "Våler", "number": "3419", "county": "Innlandet"},
        {"name": "Våler", "number": "3114", "county": "Østfold"},
    ],
}


class ResolvePlaceTests(unittest.TestCase):
    def test_source_terms_split_on_commas_and_i(self):
        self.assertEqual(
            source_terms("Gol i Hallingdal, Buskerud"), ["gol", "hallingdal", "buskerud"]
        )

    def test_county_without_comma_and_current_county_alone(self):
        self.assertEqual(resolve_place("Bø Telemark", MUNICIPALITIES)["name"], "Midt-Telemark")
        result = resolve_place("Akershus", MUNICIPALITIES)
        self.assertEqual((result["level"], result["name"]), ("county", "Akershus"))

    def test_former_name_requires_county_context(self):
        self.assertEqual(resolve_place("Mo, Telemark", MUNICIPALITIES)["name"], "Tokke")
        self.assertIsNone(resolve_place("Mo", MUNICIPALITIES))

    def test_former_name_alias_wins_over_homonym_in_other_county(self):
        result = resolve_place("Bø, Telemark", MUNICIPALITIES)
        self.assertEqual((result["name"], result["county"]), ("Midt-Telemark", "Telemark"))

    def test_spelling_variants_consolidate(self):
        self.assertEqual(
            resolve_place("Laardal, Telemark", MUNICIPALITIES)["name"],
            resolve_place("Lårdal, Telemark", MUNICIPALITIES)["name"],
        )

    def test_municipality_is_more_specific_than_region(self):
        result = resolve_place("Gol i Hallingdal, Buskerud", MUNICIPALITIES)
        self.assertEqual((result["level"], result["name"]), ("municipality", "Gol"))

    def test_several_municipalities_fall_back_to_region(self):
        result = resolve_place("Bykle, Valle, Setesdal", MUNICIPALITIES)
        self.assertEqual((result["level"], result["name"]), ("region", "Setesdal"))

    def test_region_and_historic_county(self):
        self.assertEqual(resolve_place("Hallingdal, Buskerud", MUNICIPALITIES)["name"], "Hallingdal")
        result = resolve_place("Setesdal, Aust-Agder", MUNICIPALITIES)
        self.assertEqual((result["level"], result["name"]), ("region", "Setesdal"))
        county = resolve_place("Ukjend gard, Vest-Agder", MUNICIPALITIES)
        self.assertEqual((county["level"], county["name"]), ("county", "Agder"))

    def test_compound_places_only_keep_a_shared_county(self):
        self.assertIsNone(resolve_place("Oppland og Buskerud", MUNICIPALITIES))
        result = resolve_place("Tokke og Kviteseid, Telemark", MUNICIPALITIES)
        self.assertEqual((result["level"], result["name"]), ("county", "Telemark"))

    def test_ambiguous_places_stay_unplaced(self):
        self.assertIsNone(resolve_place("Våler", MUNICIPALITIES))
        self.assertIsNone(resolve_place("Gol, Telemark", MUNICIPALITIES))

    def test_uncertain_forms_are_placed_tentatively_and_flagged(self):
        questioned = resolve_place("Tokke?, Telemark", MUNICIPALITIES)
        self.assertEqual((questioned["level"], questioned["name"]), ("municipality", "Tokke"))
        self.assertTrue(questioned["uncertain"])
        self.assertIn("?", questioned["qualifiers"])

        probable = resolve_place("truleg Kviteseid, Telemark", MUNICIPALITIES)
        self.assertEqual(probable["name"], "Kviteseid")
        self.assertTrue(probable["uncertain"])

        agreeing = resolve_place("Mo eller Lårdal, Telemark", MUNICIPALITIES)
        self.assertEqual((agreeing["level"], agreeing["name"]), ("municipality", "Tokke"))
        self.assertTrue(agreeing["uncertain"])

        slash = resolve_place("Skafså, Mo/ Lårdal, Telemark", MUNICIPALITIES)
        self.assertEqual(slash["name"], "Tokke")
        self.assertTrue(slash["uncertain"])

        shared_county = resolve_place("Tokke el. Kviteseid, Telemark", MUNICIPALITIES)
        self.assertEqual((shared_county["level"], shared_county["name"]), ("county", "Telemark"))
        self.assertTrue(shared_county["uncertain"])

        county_only = resolve_place("Telemark?", MUNICIPALITIES)
        self.assertEqual((county_only["level"], county_only["name"]), ("county", "Telemark"))
        self.assertTrue(county_only["uncertain"])

    def test_unresolvable_alternatives_stay_unplaced(self):
        # One alternative resolves and the other does not: the record could
        # lie anywhere, so no tentative placement is made.
        self.assertIsNone(resolve_place("Bykle / Holsa i Veum", MUNICIPALITIES))
        self.assertIsNone(resolve_place("Ukjend stad?", MUNICIPALITIES))
        # Alternatives in different counties are not merged.
        self.assertIsNone(resolve_place("Gol eller Bykle", MUNICIPALITIES))


if __name__ == "__main__":
    unittest.main()
