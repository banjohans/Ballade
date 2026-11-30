#!/usr/bin/env python3
"""Reconcile source place assertions with exact names in Kartverket SSR."""

from __future__ import annotations

import argparse
import json
import math
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent.parent
INDEX_PATH = ROOT / "data/derived/archive-data.js"
DERIVED_ROOT = ROOT / "data/derived"
CACHE_PATH = DERIVED_ROOT / "kartverket-ssr-cache.json"
REPORT_PATH = DERIVED_ROOT / "geography-reconciliation-report.json"
API_ROOT = "https://api.kartverket.no/stedsnavn/v1"
API_ATTRIBUTION = "Kartverket, Sentralt stadnamnregister (SSR)"
LOCALITY_TYPES = {
    "by",
    "bydel",
    "bygdelag (bygd)",
    "gard",
    "gård",
    "grend",
    "tettbebyggelse",
    "tettsted",
}
ADMINISTRATIVE_TYPES = {"fylke", "kommune", "annen administrativ inndeling"}
SPECIFIC_FEATURE_TYPES = {
    "adressenavn",
    "bru",
    "bruk",
    "gard",
    "gård",
    "hotell",
    "hyttefelt",
    "navnegard",
    "seter/støl",
    "setervoll",
}
SUPPORTED_GEOMETRIES = {
    "Point",
    "MultiPoint",
    "LineString",
    "MultiLineString",
    "Polygon",
    "MultiPolygon",
}
AMBIGUITY_MARKERS = re.compile(
    r"\?|/|\b(?:eller|el\.|evt\.|truleg|trolig)\b|\bog\b",
    re.IGNORECASE,
)


def _normalise_name(value: str) -> str:
    return value.strip().strip(" .;,").casefold()


def _source_parts(raw_place: str) -> tuple[str | None, list[str], str | None]:
    if not raw_place.strip():
        return None, [], "empty-source-place"
    if AMBIGUITY_MARKERS.search(raw_place):
        return None, [], "uncertain-or-compound-source-place"

    parts = [part.strip() for part in raw_place.split(",")]
    candidate = parts[0].strip(" \t\r\n\"'“”‘’.,;:()[]{}")
    if not candidate or len(candidate) > 100:
        return None, parts[1:], "invalid-search-name"
    if candidate.casefold() in {"uten lokalitet", "uten lokalisering", "ukjent"}:
        return None, parts[1:], "non-localisable-source-place"
    return candidate, parts[1:], None


def _exact_candidates(
    query_name: str,
    context: list[str],
    search_response: dict[str, Any],
) -> tuple[dict[str, Any] | None, str]:
    metadata = search_response.get("metadata") or {}
    returned = search_response.get("navn") or []
    total = metadata.get("totaltAntallTreff")
    if isinstance(total, int) and total > len(returned):
        return None, "search-results-truncated"

    exact_by_id: dict[int, dict[str, Any]] = {}
    expected = _normalise_name(query_name)
    for candidate in returned:
        if _normalise_name(candidate.get("skrivemåte", "")) != expected:
            continue
        stedsnummer = candidate.get("stedsnummer")
        if isinstance(stedsnummer, int):
            exact_by_id.setdefault(stedsnummer, candidate)
    exact = list(exact_by_id.values())
    if not exact:
        return None, "no-exact-name-match"

    context_parent = _normalise_name(context[0]) if context else ""
    context_matches = [
        item
        for item in exact
        if context_parent
        in {
            _normalise_name(entry.get("fylkesnavn", ""))
            for entry in item.get("fylker", [])
        }
        | {
            _normalise_name(entry.get("kommunenavn", ""))
            for entry in item.get("kommuner", [])
        }
    ]
    if context and not context_matches:
        return None, "source-context-not-confirmed"
    if context_matches:
        exact = context_matches

    if len(exact) > 1:
        locality_matches = [
            item
            for item in exact
            if _normalise_name(item.get("navneobjekttype", "")) in LOCALITY_TYPES
        ]
        if len(locality_matches) == 1:
            exact = locality_matches
        else:
            return None, "multiple-exact-name-matches"

    match = exact[0]
    return match, "exact-name-and-context" if context_matches else "unique-exact-name"


def _valid_coordinates(coordinates: Any) -> bool:
    if (
        isinstance(coordinates, list)
        and len(coordinates) >= 2
        and all(isinstance(value, (int, float)) and math.isfinite(value) for value in coordinates[:2])
    ):
        longitude, latitude = coordinates[:2]
        return -180 <= longitude <= 180 and -90 <= latitude <= 90
    return isinstance(coordinates, list) and bool(coordinates) and all(
        _valid_coordinates(value) for value in coordinates
    )


def _validated_geometry(place_response: dict[str, Any]) -> dict[str, Any] | None:
    items = place_response.get("navn") or []
    if len(items) != 1:
        return None
    geometry = ((items[0].get("geojson") or {}).get("geometry")) or {}
    if geometry.get("type") not in SUPPORTED_GEOMETRIES:
        return None
    coordinates = geometry.get("coordinates")
    if not _valid_coordinates(coordinates):
        return None
    return geometry


def _registry_names(entries: Any, name_key: str) -> list[str]:
    if not isinstance(entries, list):
        return []
    return sorted(
        {
            entry[name_key]
            for entry in entries
            if isinstance(entry, dict)
            and isinstance(entry.get(name_key), str)
            and entry[name_key]
        }
    )


def _feature_rejection_reason(
    feature_type: str,
    geometry: dict[str, Any],
    context: list[str],
    municipalities: list[dict[str, Any]],
) -> str | None:
    context_parent = _normalise_name(context[0]) if context else ""
    municipality_names = {
        _normalise_name(entry.get("kommunenavn", "")) for entry in municipalities
    }
    if (
        _normalise_name(feature_type) in SPECIFIC_FEATURE_TYPES
        and context_parent not in municipality_names
    ):
        return "specific-feature-without-municipality-context"
    if (
        geometry.get("type") not in {"Polygon", "MultiPolygon"}
        and _normalise_name(feature_type) in ADMINISTRATIVE_TYPES
    ):
        return "administrative-feature-without-area-geometry"
    return None


def _load_index(path: Path) -> tuple[dict[str, Any], str]:
    text = path.read_text(encoding="utf-8")
    prefix = "window.archiveDataset = "
    if not text.startswith(prefix):
        raise ValueError(f"Unexpected archive index format: {path}")
    body = text[len(prefix) :].strip()
    if body.endswith(";"):
        body = body[:-1]
    return json.loads(body), prefix


def _write_index(path: Path, index: dict[str, Any], prefix: str) -> None:
    encoded = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
    path.write_text(f"{prefix}{encoded};\n", encoding="utf-8")


def _load_cache(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"names": {}, "places": {}}
    cached = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(cached.get("names"), dict) or not isinstance(cached.get("places"), dict):
        raise ValueError(f"Invalid Kartverket cache: {path}")
    return cached


def _save_cache(path: Path, cache: dict[str, Any]) -> None:
    path.write_text(
        json.dumps(cache, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _fetch_json(url: str) -> dict[str, Any]:
    request = Request(
        url,
        headers={"User-Agent": "Balladearkivet-local-geography-index/1.0"},
    )
    try:
        with urlopen(request, timeout=30) as response:
            payload = json.load(response)
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Kartverket SSR request failed for {url}: {error}") from error
    if not isinstance(payload, dict):
        raise RuntimeError(f"Kartverket SSR returned an unexpected response for {url}.")
    return payload


def _get_cached_response(
    cache: dict[str, Any],
    cache_group: str,
    cache_key: str,
    url: str,
    *,
    refresh: bool,
    delay: float,
) -> dict[str, Any]:
    cached = cache[cache_group].get(cache_key)
    if cached and not refresh:
        return cached["response"]
    response = _fetch_json(url)
    cache[cache_group][cache_key] = {
        "retrievedAt": datetime.now(timezone.utc).isoformat(),
        "response": response,
    }
    _save_cache(CACHE_PATH, cache)
    if delay:
        time.sleep(delay)
    return response


def _reconcile(
    index: dict[str, Any],
    *,
    refresh: bool,
    delay: float,
) -> tuple[dict[str, Any], dict[str, Any]]:
    cache = _load_cache(CACHE_PATH)
    raw_places = sorted(
        {record.get("place", "") for record in index.get("records", []) if record.get("place")}
    )
    queries: dict[str, list[str]] = {}
    skipped: dict[str, str] = {}
    for raw_place in raw_places:
        name, context, reason = _source_parts(raw_place)
        if reason:
            skipped[raw_place] = reason
        else:
            queries.setdefault(name, []).append(raw_place)

    now = datetime.now(timezone.utc).isoformat()
    matches_by_raw_place: dict[str, dict[str, Any]] = {}
    unresolved_by_raw_place: dict[str, str] = dict(skipped)
    for query_name, source_places in sorted(queries.items()):
        params = urlencode(
            {
                "sok": query_name,
                "fuzzy": "false",
                "utkoordsys": "4326",
                "treffPerSide": "500",
            }
        )
        search_url = f"{API_ROOT}/navn?{params}"
        search_response = _get_cached_response(
            cache,
            "names",
            query_name,
            search_url,
            refresh=refresh,
            delay=delay,
        )

        for raw_place in source_places:
            _, context, _ = _source_parts(raw_place)
            if not context and _normalise_name(query_name) == "hallingdalen":
                unresolved_by_raw_place[raw_place] = (
                    "ambiguous-between-hallingdal-and-agder-homonym"
                )
                continue
            candidate, reason = _exact_candidates(query_name, context, search_response)
            if not candidate:
                unresolved_by_raw_place[raw_place] = reason
                continue

            registry_id = candidate["stedsnummer"]
            place_params = urlencode({"stedsnummer": registry_id, "utkoordsys": "4326"})
            place_url = f"{API_ROOT}/sted?{place_params}"
            place_response = _get_cached_response(
                cache,
                "places",
                str(registry_id),
                place_url,
                refresh=refresh,
                delay=delay,
            )
            geometry = _validated_geometry(place_response)
            if not geometry:
                unresolved_by_raw_place[raw_place] = "missing-or-invalid-registry-geometry"
                continue

            place_items = place_response.get("navn") or []
            if len(place_items) != 1:
                unresolved_by_raw_place[raw_place] = "registry-id-not-unique"
                continue
            place_item = place_items[0]
            feature_type = place_item.get("navneobjekttype", "")
            rejection_reason = _feature_rejection_reason(
                feature_type,
                geometry,
                context,
                place_item.get("kommuner", []),
            )
            if rejection_reason:
                unresolved_by_raw_place[raw_place] = rejection_reason
                continue

            match_url = f"{API_ROOT}/sted?{place_params}"
            matches_by_raw_place[raw_place] = {
                "registry": API_ATTRIBUTION,
                "registryId": registry_id,
                "label": candidate.get("skrivemåte"),
                "geometry": geometry,
                "featureType": feature_type,
                "counties": _registry_names(
                    place_item.get("fylker"), "fylkesnavn"
                ),
                "municipalities": _registry_names(
                    place_item.get("kommuner"), "kommunenavn"
                ),
                "precision": (
                    "representasjonspunkt"
                    if geometry.get("type") in {"Point", "MultiPoint"}
                    else "SSR-geometri"
                ),
                "status": "exact-match-not-human-reviewed",
                "method": reason,
                "query": query_name,
                "sourceUrl": match_url,
                "updatedAt": place_item.get("oppdateringsdato"),
                "retrievedAt": cache["places"][str(registry_id)]["retrievedAt"],
                "reviewer": None,
            }
            unresolved_by_raw_place.pop(raw_place, None)

    for record in index.get("records", []):
        record.pop("geographyMatches", None)
        match = matches_by_raw_place.get(record.get("place", ""))
        if match:
            record["geographyMatches"] = [match]

    mapped_records = sum(bool(record.get("geographyMatches")) for record in index.get("records", []))
    report = {
        "generatedAt": now,
        "registry": API_ATTRIBUTION,
        "api": f"{API_ROOT}/",
        "coordinateSystem": "EPSG:4326",
        "policy": (
            "Exact SSR spelling only; when source context is present, its immediate "
            "parent must match SSR county or municipality metadata. Specific features "
            "require municipality context and administrative features require area "
            "geometry. Ambiguous and unconfirmed places remain unplaced; matches are "
            "not human-reviewed."
        ),
        "rawDistinctPlaceCount": len(raw_places),
        "distinctSearchNameCount": len(queries),
        "matchedPlaceCount": len(matches_by_raw_place),
        "matchedRecordCount": mapped_records,
        "unresolvedPlaceCount": len(unresolved_by_raw_place),
        "matches": matches_by_raw_place,
        "unresolved": unresolved_by_raw_place,
    }
    return cache, report


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build a local, provenance-bearing exact-name geography index."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Add exact SSR matches to the ignored derived archive index.",
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Refresh cached SSR responses instead of reusing them.",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=0.15,
        help="Pause between new API requests in seconds (default: 0.15).",
    )
    args = parser.parse_args()
    if args.delay < 0:
        parser.error("--delay must not be negative.")
    if not INDEX_PATH.is_file():
        parser.error(f"Derived archive index is missing: {INDEX_PATH}")
    DERIVED_ROOT.mkdir(parents=True, exist_ok=True)

    index, prefix = _load_index(INDEX_PATH)
    _, report = _reconcile(index, refresh=args.refresh, delay=args.delay)
    REPORT_PATH.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    if args.apply:
        _write_index(INDEX_PATH, index, prefix)

    print(f"Distinct source place values: {report['rawDistinctPlaceCount']}")
    print(f"Exact SSR place matches: {report['matchedPlaceCount']}")
    print(f"Records with a mapped place: {report['matchedRecordCount']}")
    print(f"Unresolved place values: {report['unresolvedPlaceCount']}")
    print(f"Reconciliation report: {REPORT_PATH.relative_to(ROOT)}")
    if args.apply:
        print(f"Applied local geography index: {INDEX_PATH.relative_to(ROOT)}")
    else:
        print("Index unchanged; pass --apply to add matches to the local derived index.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
