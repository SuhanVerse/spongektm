# Development and release checks

## Requirements

- Node.js 20 or newer (the build and tests use only Node APIs).
- No runtime package manager and no installed dependencies; Leaflet and fonts are vendored.

## Commands

```bash
npm test                 # node --test tests/*.test.mjs
npm run build            # writes dist/ from the allowlist
SPONGEKTM_ROOT=dist SPONGEKTM_PORT=8101 node scripts/serve.mjs
```

Open:

- `http://127.0.0.1:8101/spongektm/`
- `http://127.0.0.1:8101/spongektm/planner/`
- `http://127.0.0.1:8101/spongektm/plans/`

The build copies a fixed allowlist, generates `version.json`, refuses missing local references in every page, and fails on unlisted files. Internal briefs, audits, workflows and evidence are not copied.

## Source layout

```text
index.html                 Home
planner/index.html         Planner document
plans/index.html           Saved plans document
styles.css                 Shared styling, responsive and print rules
src/app.js                 Planner controller: map, selection, results, save/edit
src/plans.js               Saved plans: shared storm, rows, CSV, print, files
src/home.js                Saved-plan count only
src/store.js               Versioned plan validation and browser store
src/state.js               Planner state, roof shapes, saved rows, totals
src/calc.js                Single-event water balance
src/csv.js                 Comparison CSV
src/angled-map.js          Angled (SVG) pilot map
src/data.js                Local GeoJSON and basemap loading
tests/*.test.mjs           Calculations, state, store, CSV and UI helpers
scripts/build.mjs          Allowlist build and reference checks
scripts/serve.mjs          Static server for local checks
```

## Shared state

`src/store.js` owns the schema (`v: 1`). Pages load and save the same plan:

- Planner edits the selected roof, draft, saved rows and rainfall.
- Saved plans edits rainfall, saved rows, persistence and imports.
- Home only reads the saved count.

Validation rejects unknown versions, more than six rows, duplicate ids, non-finite numbers, a starting volume above either tank, mismatched selected/draft ids and malformed raw drafts while preserving valid raw text. Invalid imports do not replace the open plan.

## Manual roofs

`createManualRoof(label)` creates a stable unique id (`manual/<time>-<counter>`); the legacy `manual` id remains recognised for old sessions. Each measured roof is a separate row and can be renamed in the Planner.

## Release checks

Before publishing:

1. `npm test` and `npm run build` pass.
2. Each page loads directly, refreshes, and survives Back/Forward (a `pageshow` reload avoids stale bfcache state).
3. At 1440, 1024, 768, 390 and 320 px: no horizontal page scroll or overlapping controls; the map and selected card are usable.
4. Add, rename and save two measured roofs; both persist across pages; edit and remove one.
5. Reload the Planner after saving; the plan returns. Toggle on-device saving, close and reopen, then clear.
6. CSV downloads and opens; JSON export/import round-trips; corrupt and over-limit imports are rejected.
7. Print preview contains rows, totals and assumptions, and no editing controls.
8. Block data requests: the roof load error is bounded and retryable. Block tiles: the map fallback keeps the planner usable.
9. Keyboard: skip link, visible focus, labelled fields, Enter/Space on controls, no focus traps.
10. Confirm no internal files are in `dist/`.

Report unrun checks honestly; a build passes compilation, not behaviour.
