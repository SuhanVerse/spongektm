# SpongeKTM

SpongeKTM is a free, account-free rainwater storage planner for Kathmandu. Choose a mapped roof in the Maitidevi pilot or enter a measured area, set one storm, and compare two tank sizes. It reports generated runoff, retained water and overflow for a single event.

**Live site:** https://suhanverse.github.io/spongektm/ — verified 27 November 2026.

**Custom domain:** `spongektm.suhankhadka.com.np` is configured in the project and Pages artifact, but its DNS record is still pending. Add the single CNAME described in [GitHub Pages notes](docs/github-pages.md#custom-domain), then enable the custom domain in Pages settings.

## What it does

- Select one of 226 mapped OpenStreetMap footprints in the Maitidevi pilot, or enter a measured roof area anywhere.
- Compare two tank capacities under one shared rainfall depth.
- Save up to six distinct roofs, including separately named measured roofs.
- Review, edit, remove, print and export the comparison, or keep a portable JSON plan.
- Work in the current tab across Home, Planner and Saved plans; opt in to on-device saving.

It is an experimental planning aid. Roof areas are footprint estimates unless measured. It does not model infiltration, water use, drainage, street flooding or structural suitability.

## Run locally

Requires Node.js 20 or newer. No dependencies are installed at runtime.

```bash
npm test
npm run build
SPONGEKTM_ROOT=dist SPONGEKTM_PORT=8101 node scripts/serve.mjs
# http://127.0.0.1:8101/spongektm/
```

The nested pages work at `.../spongektm/planner/` and `.../spongektm/plans/`.

## Documentation

- [Documentation index](docs/README.md)
- [User guide](docs/user-guide.md)
- [Method and assumptions](docs/method.md)
- [Data, attribution and limits](docs/data.md)
- [Privacy and local storage](docs/privacy.md)
- [Development and release checks](docs/development.md)
- [GitHub Pages, domain and HTTPS](docs/github-pages.md)

## Licence

Source is publicly viewable for this release, but no open-source reuse licence is granted. See [LICENSE.md](LICENSE.md). Fonts, Leaflet and map data retain their own licences; see [ATTRIBUTION.md](ATTRIBUTION.md) and the notices in `assets/fonts/` and `vendor/leaflet/`.

## Data

© OpenStreetMap contributors, ODbL 1.0. Maitidevi footprint snapshot: 24 November 2026. Generic labels only; no building is identified as a school, owner or surveyed site.
