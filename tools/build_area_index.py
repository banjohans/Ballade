#!/usr/bin/env python3
"""Build an automatic, provenance-bearing area index for source place values.

The index is a derived search aid. It never changes the source place text. Each
raw place value is linked to the most specific area named explicitly in it:
a current municipality, a documented former municipality or parish alias, a
documented traditional region, or a county. Area outlines come from Kartverket's
open municipality and county boundaries.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
INDEX_PATH = ROOT / "data/derived/archive-data.js"
CACHE_PATH = ROOT / "data/derived/kartverket-area-cache.json"
OUTPUT_PATH = ROOT / "data/derived/area-index.js"
REPORT_PATH = ROOT / "data/derived/area-index-report.json"
API_ROOT = "https://api.kartverket.no/kommuneinfo/v1"
ATTRIBUTION = "Kartverket, kommuneinfo (administrative einingar)"

# Historic county names in the sources, mapped to the county that covers the
# same area in Kartverket's current boundaries.
COUNTY_ALIASES = {
    "aust-agder": "Agder",
    "a-agder": "Agder",
    "vest-agder": "Agder",
    "agder": "Agder",
    "hordaland": "Vestland",
    "sogn og fjordane": "Vestland",
    "oppland": "Innlandet",
    "opland": "Innlandet",
    "hedmark": "Innlandet",
    "hedemark": "Innlandet",
    "sør-trøndelag": "Trøndelag",
    "nord-trøndelag": "Trøndelag",
    "telemark": "Telemark",
    "tel": "Telemark",
    "vest-telemark": "Telemark",
    "aust-telemark": "Telemark",
    **{
        name.casefold(): name
        for name in (
            "Østfold", "Akershus", "Oslo", "Innlandet", "Buskerud", "Vestfold",
            "Rogaland", "Vestland", "Møre og Romsdal", "Trøndelag", "Nordland",
            "Troms", "Finnmark",
        )
    },
}

# Former municipalities, parishes and spelling variants named in the sources.
# They are accepted only when the source also names the expected county, or a
# region inside it, so homonyms elsewhere are not merged silently.
MUNICIPALITY_ALIASES = {
    "mo": ("Tokke", "Telemark"),
    "moe": ("Tokke", "Telemark"),
    "lårdal": ("Tokke", "Telemark"),
    "laardal": ("Tokke", "Telemark"),
    "skafså": ("Tokke", "Telemark"),
    "skafsaa": ("Tokke", "Telemark"),
    "høydalsmo": ("Tokke", "Telemark"),
    "høgdalsmo": ("Tokke", "Telemark"),
    "høidalsmo": ("Tokke", "Telemark"),
    "eidsborg": ("Tokke", "Telemark"),
    "vrådal": ("Kviteseid", "Telemark"),
    "vraadal": ("Kviteseid", "Telemark"),
    "kvitseid": ("Kviteseid", "Telemark"),
    "brunkeberg": ("Kviteseid", "Telemark"),
    "morgedal": ("Kviteseid", "Telemark"),
    "rauland": ("Vinje", "Telemark"),
    "grungedal": ("Vinje", "Telemark"),
    "møsstrand": ("Vinje", "Telemark"),
    "møsstrond": ("Vinje", "Telemark"),
    "øyfjell": ("Vinje", "Telemark"),
    "tuddal": ("Hjartdal", "Telemark"),
    "sauland": ("Hjartdal", "Telemark"),
    "flatdal": ("Seljord", "Telemark"),
    "åmotsdal": ("Seljord", "Telemark"),
    "heddal": ("Notodden", "Telemark"),
    "gransherad": ("Notodden", "Telemark"),
    "sauherad": ("Midt-Telemark", "Telemark"),
    "bø": ("Midt-Telemark", "Telemark"),
    "bö": ("Midt-Telemark", "Telemark"),
    "bøherad": ("Midt-Telemark", "Telemark"),
    "treungen": ("Nissedal", "Telemark"),
    "veum": ("Fyresdal", "Telemark"),
    "åserall": ("Åseral", "Agder"),
}

# Traditional regions are outlined as the union of their current
# municipalities. This is a modern search grouping, not a historical claim.
REGIONS = {
    "hallingdal": ("Hallingdal", ["Flå", "Nesbyen", "Gol", "Hemsedal", "Ål", "Hol"]),
    "hallingdalen": ("Hallingdal", ["Flå", "Nesbyen", "Gol", "Hemsedal", "Ål", "Hol"]),
    "setesdal": ("Setesdal", ["Bykle", "Valle", "Bygland", "Evje og Hornnes", "Iveland"]),
    "sætesdal": ("Setesdal", ["Bykle", "Valle", "Bygland", "Evje og Hornnes", "Iveland"]),
    "valdres": (
        "Valdres",
        ["Vang", "Vestre Slidre", "Øystre Slidre", "Nord-Aurdal", "Sør-Aurdal", "Etnedal"],
    ),
    "hardanger": ("Hardanger", ["Ullensvang", "Ulvik", "Eidfjord", "Kvam"]),
    "vest-telemark": (
        "Vest-Telemark",
        ["Vinje", "Tokke", "Fyresdal", "Kviteseid", "Nissedal", "Seljord"],
    ),
}

SEPARATORS = re.compile(r"[,;\n]|\s+i\s+|\.\s+")
UNCERTAIN = re.compile(r"\?|/|\b(?:eller|el\.?|evt\.|truleg|trolig)\b", re.IGNORECASE)


def normalise(value: str) -> str:
    cleaned = value.strip(" \t\r\n\"'“”‘’.,;:()[]{}?-").casefold()
    return re.sub(r"\s*-\s*", "-", re.sub(r"\s+", " ", cleaned))


def source_terms(raw_place: str) -> list[str]:
    terms = []
    for term in (normalise(part) for part in SEPARATORS.split(raw_place)):
        if not term:
            continue
        # "Bø Telemark" names the county without a comma.
        head, _, tail = term.rpartition(" ")
        if head and tail in COUNTY_ALIASES:
            terms.extend([normalise(head), tail])
        else:
            terms.append(term)
    return [term for term in terms if term]


def resolve_place(
    raw_place: str,
    municipalities: dict[str, list[dict[str, str]]],
) -> dict[str, Any] | None:
    """Return the most specific explicitly named area, or None.

    Uncertain source forms (question marks, «truleg», alternatives with
    «eller»/«/») are resolved tentatively: the assignment carries
    ``uncertain: True`` plus the qualifiers found, and alternatives are only
    placed when they agree, or narrowed to a shared county. The raw source
    form is never changed.
    """
    if not raw_place.strip():
        return None
    if UNCERTAIN.search(raw_place):
        return _resolve_uncertain(raw_place, municipalities)
    return _resolve_certain(raw_place, municipalities)


def _resolve_uncertain(
    raw_place: str,
    municipalities: dict[str, list[dict[str, str]]],
) -> dict[str, Any] | None:
    qualifiers = sorted(
        {match.group(0).strip().casefold() or "?" for match in UNCERTAIN.finditer(raw_place)}
    )
    cleaned = re.sub(r"\(\?\)|\?", " ", raw_place)
    cleaned = re.sub(r"\b(?:truleg|trolig|evt\.)\s*", " ", cleaned, flags=re.IGNORECASE)
    fragments = [
        fragment
        for fragment in re.split(
            r"\s*/\s*|\beller\b|\bel\.(?=\s)|\bel\b", cleaned, flags=re.IGNORECASE
        )
        if source_terms(fragment)
    ]
    if not fragments:
        return None
    # Alternatives inherit county context named anywhere in the full value.
    county_terms = [
        term for term in source_terms(cleaned) if term in COUNTY_ALIASES
    ]
    resolved = []
    for fragment in fragments:
        fragment_terms = source_terms(fragment)
        missing = [term for term in county_terms if term not in fragment_terms]
        candidate = _resolve_certain(
            fragment + "".join(f", {term}" for term in missing), municipalities
        )
        if candidate is None:
            # An unresolvable alternative could lie anywhere: stay unplaced.
            return None
        resolved.append(candidate)
    distinct = {(entry["level"], entry["name"]) for entry in resolved}
    if len(distinct) == 1:
        assignment = resolved[0]
    else:
        counties = {entry["county"] for entry in resolved}
        if len(counties) != 1 or not next(iter(counties)):
            return None
        county = next(iter(counties))
        assignment = {
            "level": "county",
            "name": county,
            "county": county,
            "sourceTerm": next(
                (term for term in county_terms if COUNTY_ALIASES.get(term) == county),
                county.casefold(),
            ),
            "method": "uncertain-alternatives-share-county",
        }
    assignment["uncertain"] = True
    assignment["qualifiers"] = qualifiers
    return assignment


def _resolve_certain(
    raw_place: str,
    municipalities: dict[str, list[dict[str, str]]],
) -> dict[str, Any] | None:
    terms = source_terms(raw_place)

    def known(term: str) -> bool:
        return term in COUNTY_ALIASES or term in municipalities or term in REGIONS

    # "Fyresdal og Vrådal" names more than one place: keep only a shared county.
    compound = any(re.search(r"\bog\b", term) for term in terms if not known(term))
    parts = [
        part
        for term in terms
        for part in (
            [term] if known(term) else [normalise(item) for item in re.split(r"\bog\b", term)]
        )
        if part
    ]
    counties = {COUNTY_ALIASES[term] for term in parts if term in COUNTY_ALIASES}
    counties |= {
        entry["county"]
        for term in parts
        for entry in municipalities.get(term, [])
        if len(municipalities[term]) == 1 and term not in MUNICIPALITY_ALIASES
    }
    if len(counties) > 1:
        return None
    county = next(iter(counties), None)
    if compound:
        terms = [term for term in terms if term in COUNTY_ALIASES]
    regions = [REGIONS[term] for term in terms if term in REGIONS]

    municipality_matches = []
    for term in terms:
        if term in MUNICIPALITY_ALIASES:
            municipality, expected_county = MUNICIPALITY_ALIASES[term]
            if county == expected_county:
                municipality_matches.append(
                    {
                        "level": "municipality",
                        "name": municipality,
                        "county": expected_county,
                        "sourceTerm": term,
                        "method": "documented-former-name-with-county-context",
                    }
                )
            continue
        candidates = municipalities.get(term, [])
        if county:
            candidates = [entry for entry in candidates if entry["county"] == county]
        if len(candidates) == 1:
            municipality_matches.append(
                {
                    "level": "municipality",
                    "name": candidates[0]["name"],
                    "county": candidates[0]["county"],
                    "sourceTerm": term,
                    "method": "current-municipality-name",
                }
            )
    # Several different municipalities in one value are not narrowed to one.
    if len({match["name"] for match in municipality_matches}) == 1:
        return municipality_matches[0]
    if len(regions) == 1:
        label, members = regions[0]
        return {
            "level": "region",
            "name": label,
            "county": county,
            "members": members,
            "sourceTerm": next(term for term in terms if term in REGIONS),
            "method": "documented-traditional-region",
        }
    if county:
        return {
            "level": "county",
            "name": county,
            "county": county,
            "sourceTerm": next(
                (term for term in terms if COUNTY_ALIASES.get(term) == county),
                county.casefold(),
            ),
            "method": "county-name-or-former-county-name",
        }
    return None


def _fetch_json(url: str) -> Any:
    request = Request(url, headers={"User-Agent": "Balladearkivet-area-index/1.0"})
    try:
        with urlopen(request, timeout=60) as response:
            return json.load(response)
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Kartverket request failed for {url}: {error}") from error


def _cached(cache: dict[str, Any], key: str, url: str) -> Any:
    if key not in cache:
        cache[key] = {
            "url": url,
            "retrievedAt": datetime.now(timezone.utc).isoformat(),
            "response": _fetch_json(url),
        }
        CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False) + "\n", encoding="utf-8")
    return cache[key]


def _simplify(geometry: dict[str, Any], tolerance: float) -> dict[str, Any]:
    from shapely.geometry import mapping, shape

    simplified = shape(geometry).simplify(tolerance, preserve_topology=True)
    return _rounded(mapping(simplified))


def _rounded(value: Any) -> Any:
    if isinstance(value, float):
        return round(value, 5)
    if isinstance(value, (list, tuple)):
        return [_rounded(item) for item in value]
    if isinstance(value, dict):
        return {key: _rounded(item) for key, item in value.items()}
    return value


def _union(geometries: list[dict[str, Any]], tolerance: float) -> dict[str, Any]:
    from shapely.geometry import mapping, shape
    from shapely.ops import unary_union

    merged = unary_union([shape(geometry).buffer(0) for geometry in geometries])
    return _rounded(mapping(merged.simplify(tolerance, preserve_topology=True)))


def _load_records() -> list[dict[str, Any]]:
    text = INDEX_PATH.read_text(encoding="utf-8")
    prefix = "window.archiveDataset = "
    if not text.startswith(prefix):
        raise ValueError(f"Unexpected archive index format: {INDEX_PATH}")
    return json.loads(text[len(prefix) :].strip().rstrip(";"))["records"]


def build(tolerance: float) -> dict[str, Any]:
    cache: dict[str, Any] = (
        json.loads(CACHE_PATH.read_text(encoding="utf-8")) if CACHE_PATH.exists() else {}
    )
    counties = _cached(cache, "counties", f"{API_ROOT}/fylker")["response"]
    county_by_number = {entry["fylkesnummer"]: entry["fylkesnavn"] for entry in counties}
    municipality_list = _cached(cache, "municipalities", f"{API_ROOT}/kommuner")["response"]
    municipalities: dict[str, list[dict[str, str]]] = {}
    for entry in municipality_list:
        item = {
            "name": entry["kommunenavnNorsk"],
            "number": entry["kommunenummer"],
            "county": county_by_number.get(entry["kommunenummer"][:2], ""),
        }
        for name in {entry["kommunenavnNorsk"], entry["kommunenavn"]}:
            municipalities.setdefault(normalise(name), []).append(item)
    municipality_by_name = {
        item["name"]: item for items in municipalities.values() for item in items
    }
    county_number = {name: number for number, name in county_by_number.items()}

    records = _load_records()
    raw_places = sorted({record.get("place", "") for record in records if record.get("place")})
    place_areas: dict[str, dict[str, Any]] = {}
    unresolved: list[str] = []
    for raw_place in raw_places:
        resolved = resolve_place(raw_place, municipalities)
        if resolved:
            place_areas[raw_place] = resolved
        else:
            unresolved.append(raw_place)

    areas: dict[str, dict[str, Any]] = {}

    def area_geometry(level: str, name: str) -> tuple[dict[str, Any], str]:
        if level == "county":
            number = county_number[name]
            url = f"{API_ROOT}/fylker/{number}/omrade?utkoordsys=4326"
            response = _cached(cache, f"county:{number}", url)
        else:
            number = municipality_by_name[name]["number"]
            url = f"{API_ROOT}/kommuner/{number}/omrade?utkoordsys=4326"
            response = _cached(cache, f"municipality:{number}", url)
        return response["response"]["omrade"], url

    for assignment in place_areas.values():
        level, name = assignment["level"], assignment["name"]
        key = f"{level}:{name}"
        assignment["areaKey"] = key
        if key in areas:
            continue
        if level == "region":
            member_geometries = []
            urls = []
            for member in assignment["members"]:
                geometry, url = area_geometry("municipality", member)
                member_geometries.append(geometry)
                urls.append(url)
            geometry = _union(member_geometries, tolerance)
            member_counties = sorted(
                {municipality_by_name[member]["county"] for member in assignment["members"]}
            )
            areas[key] = {
                "key": key,
                "level": level,
                "label": name,
                "county": member_counties[0] if len(member_counties) == 1 else None,
                "members": assignment["members"],
                "geometry": geometry,
                "sourceUrls": urls,
            }
        else:
            raw_geometry, url = area_geometry(level, name)
            areas[key] = {
                "key": key,
                "level": level,
                "label": name,
                "county": assignment["county"],
                "geometry": _simplify(raw_geometry, tolerance),
                "sourceUrls": [url],
            }
    for assignment in place_areas.values():
        assignment.pop("members", None)
        if assignment["level"] == "region":
            assignment["county"] = areas[assignment["areaKey"]]["county"]

    # Every county with linked records gets an outline so the map can be
    # browsed from county to region to municipality.
    for county in sorted({area["county"] for area in list(areas.values()) if area["county"]}):
        key = f"county:{county}"
        if key not in areas:
            raw_geometry, url = area_geometry("county", county)
            areas[key] = {
                "key": key,
                "level": "county",
                "label": county,
                "county": county,
                "geometry": _simplify(raw_geometry, tolerance),
                "sourceUrls": [url],
            }

    mapped_records = sum(1 for record in records if record.get("place") in place_areas)
    uncertain_places = [raw for raw, entry in place_areas.items() if entry.get("uncertain")]
    uncertain_records = sum(
        1 for record in records if record.get("place") in set(uncertain_places)
    )
    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "attribution": ATTRIBUTION,
        "api": API_ROOT,
        "status": "automatic-not-human-reviewed",
        "policy": (
            "Most specific area explicitly named in the source place value. Former "
            "names need matching county context; regions are unions of listed "
            "current municipalities. Uncertain forms (?, truleg, eller, /) are "
            "placed tentatively and flagged uncertain only when the alternatives "
            "agree or share a county; conflicting values stay unplaced."
        ),
        "simplificationToleranceDegrees": tolerance,
        "rawDistinctPlaceCount": len(raw_places),
        "areaLinkedPlaceCount": len(place_areas),
        "areaLinkedRecordCount": mapped_records,
        "uncertainPlaceCount": len(uncertain_places),
        "uncertainRecordCount": uncertain_records,
        "uncertainPlaces": sorted(uncertain_places),
        "recordCount": len(records),
        "areaCount": len(areas),
        "unresolved": unresolved,
    }
    return {"areas": areas, "placeAreas": place_areas, "report": report}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tolerance", type=float, default=0.003)
    args = parser.parse_args()
    if not INDEX_PATH.is_file():
        parser.error(f"Derived archive index is missing: {INDEX_PATH}")
    index = build(args.tolerance)
    OUTPUT_PATH.write_text(
        "window.archiveAreaIndex = "
        + json.dumps(index, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    REPORT_PATH.write_text(
        json.dumps(index["report"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    report = index["report"]
    print(f"Area-linked place values: {report['areaLinkedPlaceCount']} / {report['rawDistinctPlaceCount']}")
    print(f"Area-linked records: {report['areaLinkedRecordCount']} / {report['recordCount']}")
    print(f"Areas: {report['areaCount']}")
    print(f"Wrote {OUTPUT_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
