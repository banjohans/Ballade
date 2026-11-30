import unittest
from unittest.mock import patch

from tools.reconcile_geography import (
    _reconcile,
    _exact_candidates,
    _feature_rejection_reason,
    _registry_names,
    _source_parts,
    _validated_geometry,
)


class ReconcileGeographyTests(unittest.TestCase):
    def test_extracts_a_candidate_without_changing_the_source_assertion(self):
        raw_place = "\nHøydalsmo, Lårdal, Telemark"

        candidate, context, reason = _source_parts(raw_place)

        self.assertEqual(candidate, "Høydalsmo")
        self.assertEqual(context, ["Lårdal", "Telemark"])
        self.assertIsNone(reason)
        self.assertEqual(raw_place, "\nHøydalsmo, Lårdal, Telemark")

    def test_uncertain_or_compound_assertions_are_not_geocoded(self):
        candidate, _, reason = _source_parts("Mo eller Lårdal?, Telemark")

        self.assertIsNone(candidate)
        self.assertEqual(reason, "uncertain-or-compound-source-place")

    def test_exact_name_and_context_select_a_unique_locality(self):
        response = {
            "metadata": {"totaltAntallTreff": 3},
            "navn": [
                {
                    "stedsnummer": 1,
                    "skrivemåte": "Kviteseid",
                    "navneobjekttype": "Bru",
                    "fylker": [{"fylkesnavn": "Telemark"}],
                    "kommuner": [{"kommunenavn": "Kviteseid"}],
                },
                {
                    "stedsnummer": 2,
                    "skrivemåte": "Kviteseid",
                    "navneobjekttype": "Tettsted",
                    "fylker": [{"fylkesnavn": "Telemark"}],
                    "kommuner": [{"kommunenavn": "Kviteseid"}],
                },
                {
                    "stedsnummer": 3,
                    "skrivemåte": "Kviteseid",
                    "navneobjekttype": "Tettsted",
                    "fylker": [{"fylkesnavn": "Vestland"}],
                    "kommuner": [{"kommunenavn": "Kviteseid"}],
                },
            ],
        }

        match, method = _exact_candidates(
            "Kviteseid", ["Telemark"], response
        )

        self.assertEqual(match["stedsnummer"], 2)
        self.assertEqual(method, "exact-name-and-context")

    def test_context_must_match_the_immediate_parent(self):
        response = {
            "metadata": {"totaltAntallTreff": 1},
            "navn": [
                {
                    "stedsnummer": 1,
                    "skrivemåte": "Asker",
                    "navneobjekttype": "Tettsted",
                    "fylker": [{"fylkesnavn": "Akershus"}],
                    "kommuner": [{"kommunenavn": "Asker"}],
                }
            ],
        }

        match, reason = _exact_candidates("Asker", ["Lier", "Akershus"], response)

        self.assertIsNone(match)
        self.assertEqual(reason, "source-context-not-confirmed")

    def test_precise_features_need_municipality_context(self):
        reason = _feature_rejection_reason(
            "Gard",
            {"type": "Point"},
            ["Rogaland"],
            [{"kommunenavn": "Bjerkreim"}],
        )

        self.assertEqual(reason, "specific-feature-without-municipality-context")

    def test_administrative_features_need_area_geometry(self):
        reason = _feature_rejection_reason(
            "Kommune",
            {"type": "MultiLineString"},
            ["Rogaland"],
            [{"kommunenavn": "Sokndal"}],
        )

        self.assertEqual(reason, "administrative-feature-without-area-geometry")

    def test_unscoped_hallingdalen_is_not_placed_at_the_agder_homonym(self):
        cache = {
            "names": {
                "Hallingdalen": {
                    "response": {
                        "metadata": {"totaltAntallTreff": 1},
                        "navn": [
                            {
                                "stedsnummer": 104905,
                                "skrivemåte": "Hallingdalen",
                                "navneobjekttype": "Dal",
                                "fylker": [{"fylkesnavn": "Agder"}],
                                "kommuner": [{"kommunenavn": "Åseral"}],
                            }
                        ],
                    }
                }
            },
            "places": {},
        }
        index = {"records": [{"bin": "3702", "place": "Hallingdalen"}]}

        with patch("tools.reconcile_geography._load_cache", return_value=cache):
            _, report = _reconcile(index, refresh=False, delay=0)

        self.assertNotIn("geographyMatches", index["records"][0])
        self.assertEqual(
            report["unresolved"]["Hallingdalen"],
            "ambiguous-between-hallingdal-and-agder-homonym",
        )

    def test_extracts_unique_registry_administrative_names(self):
        names = _registry_names(
            [
                {"fylkesnavn": "Agder"},
                {"fylkesnavn": "Agder"},
                {"fylkesnavn": ""},
                {"other": "ignored"},
            ],
            "fylkesnavn",
        )

        self.assertEqual(names, ["Agder"])
        self.assertEqual(_registry_names(None, "fylkesnavn"), [])

    def test_ambiguous_names_and_truncated_results_stay_unplaced(self):
        response = {
            "metadata": {"totaltAntallTreff": 2},
            "navn": [
                {"stedsnummer": 1, "skrivemåte": "Berg", "navneobjekttype": "Gard"},
                {"stedsnummer": 2, "skrivemåte": "Berg", "navneobjekttype": "Gard"},
            ],
        }
        match, reason = _exact_candidates("Berg", [], response)
        self.assertIsNone(match)
        self.assertEqual(reason, "multiple-exact-name-matches")

        truncated, reason = _exact_candidates(
            "Berg",
            [],
            {"metadata": {"totaltAntallTreff": 501}, "navn": response["navn"]},
        )
        self.assertIsNone(truncated)
        self.assertEqual(reason, "search-results-truncated")

    def test_rejects_invalid_or_unavailable_geometry(self):
        invalid = {
            "navn": [
                {
                    "geojson": {
                        "geometry": {
                            "type": "Point",
                            "coordinates": [250, 60],
                        }
                    }
                }
            ]
        }
        self.assertIsNone(_validated_geometry(invalid))
        self.assertIsNone(_validated_geometry({"navn": []}))


if __name__ == "__main__":
    unittest.main()
