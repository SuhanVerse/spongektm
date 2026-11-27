# User guide

SpongeKTM compares rainwater storage for roofs under one storm event. It is a planning estimate, not a forecast, engineering design or flood model.

## Pages

- **Home** explains the tool and opens the planner.
- **Planner** is where you choose a roof, set the storm and compare two tanks.
- **Saved plans** compares up to six saved roofs, prints, exports CSV or a portable JSON plan, and reopens a roof in the planner.

The navigation is shared, and each page can be opened or refreshed directly. Work is kept in the current tab. On **Saved plans** you can also opt in to saving on this device.

## Choose a roof

On the Planner, use the angled map, switch to the geographic Map, or open **Browse all pilot roofs** and filter by roof number or OSM id. The Maitidevi pilot has 226 mapped footprints; they use generic labels, not real building names.

To use a roof outside the pilot, choose **New measured roof** (or the measured option in the roof picker) and enter a measured area. Give each measured roof a short name. Two measured roofs with different names and areas are saved separately, even when the areas are similar.

## Set the storm and tanks

- **Storm rainfall** is one event depth in millimetres, shared by every saved roof.
- **Roof area** is the mapped footprint estimate by default; replace it with a measured area when you have one.
- **Runoff coefficient** is the share of rain that becomes roof runoff, from 0 to 1.
- **Scenario A / B tank** are two independent capacities for the same roof.
- **Water already stored** is the starting contents; it must fit in both tanks.

Changing rainfall recalculates this roof and every saved roof. The initial 30 mm is an example, not a forecast.

## Results

The Planner shows generated runoff, retained water and overflow for Scenario A, and a bar comparison for both tanks. Retained water is limited by free tank space; overflow is the rest of the modelled runoff. Overflow is not street flood depth.

## Save, edit and compare

**Add to comparison** saves the current roof and its inputs, up to six unique roofs. Editing a saved roof shows an unsaved-changes state; **Update comparison** applies it. Rainfall remains shared.

On **Saved plans** you can:

- change the shared storm;
- edit a row in the Planner or remove it;
- see per-roof and total retained/overflow values;
- export the comparison as CSV and print it;
- export or import a portable JSON plan;
- enable on-device saving or clear SpongeKTM’s browser data.

## Portable plans and CSV

A **plan file** (JSON) restores the selected roof, draft, saved roofs and rainfall in another tab, browser or origin. An **import** replaces the plan currently open in that tab; unsupported, corrupt or over-limit files are rejected without changing the current plan.

CSV contains the saved rows, both tank scenarios, units, data date, attribution and assumptions. It is a report, not a restorable plan.

## Print

**Print comparison** on Saved plans prints the saved rows and totals with inputs, assumptions, date and attribution. The interactive maps and editing controls are omitted.

## Worked example

A 200 m² roof with 30 mm rain and a runoff coefficient of 0.8 generates 4,800 L. With an empty 3,000 L tank it retains 3,000 L and overflows 1,800 L. With 1,000 L already stored, it retains 2,000 L and overflows 2,800 L; the tank ends full at 3,000 L.

## Limits

The model uses one storm, instantaneous storage, no water use, no infiltration, no evaporation, no pipe losses and no drain routing. Areas are footprint estimates unless measured. Site suitability for a tank or recharge requires a separate assessment.
