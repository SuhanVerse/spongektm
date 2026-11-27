# Method and assumptions

SpongeKTM uses a single-event roof water balance. It compares two tank capacities on the same roof under the same rainfall.

## Inputs

| Symbol | Meaning | Unit |
| --- | --- | --- |
| `A` | Roof area (mapped footprint estimate or measured) | m² |
| `P` | Storm rainfall depth for one event | mm |
| `C` | Runoff coefficient, 0–1 | — |
| `K` | Tank capacity for the scenario | L |
| `I` | Water already in the tank | L |

All derived values must be finite; values outside the supported numeric range are rejected rather than shown as `∞` or `NaN`.

## Calculation

```text
generatedL = A × P × C
availableL = K − I
retainedL  = min(generatedL, availableL)
overflowL  = max(0, generatedL − availableL)
finalTankL = I + retainedL
```

`K` and `I` are litres. `A × P` gives litres directly because 1 mm over 1 m² is 1 L.

Scenario A and Scenario B use the same roof, rainfall, coefficient and starting storage, but their own capacities. Totals on Saved plans sum the independent tanks; no roof is counted twice.

## Worked example

`A = 200 m²`, `P = 30 mm`, `C = 0.8`, `K = 3,000 L`, `I = 0`:

```text
generated = 200 × 30 × 0.8 = 4,800 L
retained  = min(4,800, 3,000) = 3,000 L
overflow  = 1,800 L
```

With `I = 1,000 L`, free space is 2,000 L, so retained is 2,000 L and overflow 2,800 L.

## What is modelled

- Rain falling on the roof footprint in one event.
- Collection losses through one runoff coefficient.
- Instantaneous storage up to free tank capacity.
- Overflow when runoff exceeds free capacity.

## What is not modelled

- Rainfall intensity, duration or a time series; one depth is applied at once.
- First-flush diversion, gutter/downpipe capacity, filtration or pipe losses beyond `C`.
- Water use during or after the event, tank drawdown, evaporation or leakage.
- Infiltration, recharge, soil, groundwater, drain routing or street flooding.
- Roof slope, material-specific coefficients, tank placement, structural or site suitability.
- Multiple roofs draining to one shared tank; each saved roof keeps its own tanks.

Mapped areas are footprint estimates, not measured roof planes. Replace them with a measured area for a better estimate. Results are comparative scenarios and should not be used as an engineering design, a flood forecast or a claim about a specific building.
