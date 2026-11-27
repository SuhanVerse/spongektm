# Maitidevi pilot map data

The local extract contains building footprints and roads from OpenStreetMap. The retrieval timestamp, request bounding box, source URL and file hashes are in manifest.json. It was fetched during preparation on 24 November 2026.

Buildings include only closed ways wholly within the small pilot bounding box. Relations, complex multipolygons and boundary-crossing buildings are excluded. Road geometries can cross the bounds. Coverage is incomplete at Valley scale and may be outdated or inaccurate at roof scale.

Each footprint has a generic label, stable OSM way identifier, estimated area_m2 and area_source. Areas were calculated using a spherical ring-area formula with mean Earth radius 6,371,008.8 m. These are mapped projected footprints, subject to mapping and numerical limitations. Building use, ownership, downpipes and installation suitability have not been surveyed.

OSM way 906199099 is Roof 146 in this snapshot, with estimated area 211.99 m². Using 30 mm and C=0.8 gives 5,087.76 L generated. A 3,000 L empty tank retains 3,000 L and overflows 2,087.76 L. Prefer the rounded 200 m² example in SPEC.md for independent calculation tests.

## Attribution and license

© OpenStreetMap contributors. This extract is available under the Open Database License, ODbL 1.0. Preserve visible attribution on the map and source/license information with the dataset and exports. Publicly distributed modified databases must comply with the applicable ODbL requirements.

- [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright)
- [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- [OSM standard tile usage policy](https://operations.osmfoundation.org/policies/tiles/)

Local geometry can be served as part of this demo. OSM raster tile prefetching is prohibited by the standard tile policy. Optional online basemap requests should follow ordinary interactive usage and preserve a valid Referer. The local roads, polygons, roof list and manual area input provide a useful fallback.
