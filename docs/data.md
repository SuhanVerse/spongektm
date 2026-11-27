# Data, attribution and limits

## Maitidevi pilot

The pilot covers 226 building footprints around Maitidevi, Kathmandu. Footprints come from a local OpenStreetMap extract (`data/maitidevi-buildings.geojson`) with a 24 November 2026 snapshot. Roof labels are generic numbers such as “Roof 146”; no building is identified as a school, owner, project or surveyed site.

Areas are footprint areas in square metres. They are not measured roof planes: parapets, slopes, overhangs, internal walls and multiple levels are not separately modelled. Replace the area with a measurement when it matters.

## OpenStreetMap

© OpenStreetMap contributors, data available under the [Open Database License (ODbL) 1.0](https://www.openstreetmap.org/copyright).

- Source: OpenStreetMap building footprints for the pilot area.
- Snapshot: 24 November 2026.
- Processing: local extract, area calculation, generic label assignment, and removal of identifying project fields.
- The site displays the required attribution in the Planner, Saved plans and footer.

OSM data is © OpenStreetMap contributors and ODbL 1.0 applies to the database and derived database. The application code has its own [licence decision](../LICENSE.md).

## Online basemap

The geographic Map loads raster tiles from `tile.openstreetmap.org` under the [OSM Foundation tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Requests go directly from the browser to OSM and reveal the visitor’s IP address and viewed area to OSM. The Angled map, local footprints and calculator work without tiles; if tiles are blocked or slow, the Planner remains usable.

No third-party analytics, advertising or tracking scripts are included.

## General roof

Choosing **New measured roof** (or the measured option in the picker) lets you enter any area. The map remains centred on the pilot, but the calculation does not depend on the map. No address or building identity is looked up.

## Freshness and corrections

The pilot is a fixed snapshot, not a live OSM query. OSM changes after the snapshot are not reflected. If a footprint is wrong for a planning decision, measure the roof or use a measured area. Corrections to the pilot would require a new extract and a new release.
