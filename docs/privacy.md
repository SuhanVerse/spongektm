# Privacy and local storage

SpongeKTM has no accounts, no sign-in, no analytics, no advertising and no server-side application database. The planner runs in the browser.

## What is stored

Work is kept in **sessionStorage** for this tab by default under app-scoped keys:

- `spongektm.plan.v1` — the versioned plan: rainfall, selected roof, current draft and up to six saved roofs.
- `spongektm.plan.persist.v1` — an on-device copy, only after you opt in.
- `spongektm.plan.persist-enabled.v1` — the on-device preference.

The plan includes roof labels, areas, coefficients, tank capacities and starting storage. It does not include a name, email, address, account or location.

## On-device saving

The **Also keep this plan on this device** switch on Saved plans copies the plan to **localStorage** so it survives closing the tab. It is off by default. Turning it off removes the on-device copy and the preference; the tab keeps its session copy. **Clear saved plans** removes SpongeKTM’s own session and on-device keys and resets the plan. It does not affect other sites or exported files.

Clearing browser site data also removes these keys. Private or restricted browsing may block storage; the planner then reports that storage is unavailable and keeps working in memory for the current page.

## Network requests

- The site is static and makes no API calls to SpongeKTM.
- The geographic Map requests raster tiles from `tile.openstreetmap.org`. Those requests reveal the visitor’s IP address and viewed map area to the OpenStreetMap Foundation under its tile policy.
- The optional map library and local data ship with the site. Fonts are local; no font CDN is used.
- The data snapshot is fetched from the same origin on the Planner.

There is no analytics endpoint, error-reporting service, advertising pixel or third-party script.

## Plan files and CSV

Exporting creates a file on your device. SpongeKTM does not upload it. Importing reads a file you choose; an invalid file is rejected without replacing the current plan. CSV downloads contain the comparison and attribution, not browser identifiers.

## Links

Documentation links go to GitHub. Following one is a normal request to GitHub under its privacy policy. The site itself does not embed GitHub content.
