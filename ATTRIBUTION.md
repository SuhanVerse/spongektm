# SpongeKTM attribution and data notes

SpongeKTM uses openly licensed components.

## Maitidevi map extract

- Source: OpenStreetMap, `https://www.openstreetmap.org/`
- Extract request: `https://api.openstreetmap.org/api/0.6/map?bbox=85.3327,27.7052,85.3348,27.7071`
- Retrieved: 2026-11-24T17:03:55Z
- License: Open Database License (ODbL) 1.0, `https://opendatacommons.org/licenses/odbl/1-0/`
- Attribution: © OpenStreetMap contributors, `https://www.openstreetmap.org/copyright`
- Contents: 226 closed building ways wholly inside the bounding box and 14 road/path ways
- Hashes, counts and provenance: `data/manifest.json`
- Dataset notes: `data/README.md`

Areas are spherical estimates of mapped building footprints. They are not
surveyed roof catchments. Building use, ownership, downpipes and installation
suitability are unknown. Generic "Roof" labels do not identify schools.

## Leaflet 1.9.4

- Source and file hashes: `vendor/leaflet/SOURCE.md`
- License: BSD-2-Clause, `vendor/leaflet/LICENSE`
- Served locally; no CDN is required.

## Typefaces

- XCharter (`SuhanVerse Serif`) — Bitstream Free font license
- Inter (`SuhanVerse Sans`) — SIL Open Font License 1.1
- Provenance, upstream links and file hashes: `assets/fonts/SOURCE.md`
- Notices: `assets/fonts/LICENSE-XCharter.txt`, `assets/fonts/LICENSE-Inter.txt`
- Served locally; no font CDN or network request is required.

## Online basemap

The optional basemap uses the OpenStreetMap standard tile service under its
tile usage policy (`https://operations.osmfoundation.org/policies/tiles/`).
Requests are ordinary interactive browser requests with attribution. The site
does not prefetch tiles. Local footprints, local roads, the roof list and the
calculator remain usable if tiles fail or are blocked.

## Limits

The calculation is a single-event water balance. Roof overflow is not a street
flood depth and does not model drains, terrain or surrounding catchments.
Recharge suitability is not assessed. This is an experimental planning aid,
not an official school, municipal or ward tool.
