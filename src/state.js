// Comparison state: one shared rainfall, each roof keeps its own inputs and
// independent tank(s). Saved rows carry no results; results derive from the
// current shared rainfall so edits recalculate everything immediately.

import { calculateEvent } from './calc.js';

export const MAX_SAVED_ROOFS = 6;

let manualCounter = 0;

/** One stable identity per measured roof, independent of its area. */
export function createManualRoof(label = 'Measured roof') {
  manualCounter += 1;
  return {
    id: `manual/${Date.now().toString(36)}-${manualCounter.toString(36)}`,
    label: String(label).trim().slice(0, 80) || 'Measured roof',
    mappedAreaM2: null,
    areaSource: 'Manual entry (unsurveyed)',
    osmId: null,
    feature: null,
    layer: null,
  };
}
export const DEFAULT_SCENARIO = Object.freeze({
  coefficient: 0.8,
  capacityA: 3000,
  capacityB: 6000,
  initialL: 0,
});

export function createDraftForRoof(roof, scenario = DEFAULT_SCENARIO) {
  return {
    id: roof.id,
    label: roof.label,
    areaM2: roof.mappedAreaM2,
    coefficient: scenario.coefficient,
    capacityA: scenario.capacityA,
    capacityB: scenario.capacityB,
    initialL: scenario.initialL,
  };
}

export function createPlanner(roof, rainfallMm = 30) {
  return {
    rainfallMm,
    selectedRoof: roof,
    draft: createDraftForRoof(roof),
    saved: [],
  };
}

export function savedRowToRoof(row) {
  return {
    id: row.id,
    label: row.label,
    mappedAreaM2: row.areaM2,
    areaSource: row.areaSource,
    osmId: row.osmId ?? null,
  };
}

export function findSaved(state, id) {
  return state.saved.find((row) => row.id === id) ?? null;
}

/** Selecting a saved roof restores its saved inputs. */
export function selectRoof(state, roof) {
  const saved = findSaved(state, roof.id);
  if (saved) {
    return {
      ...state,
      selectedRoof: roof,
      draft: {
        id: saved.id,
        label: saved.label,
        areaM2: saved.areaM2,
        coefficient: saved.coefficient,
        capacityA: saved.capacityA,
        capacityB: saved.capacityB,
        initialL: saved.initialL,
      },
    };
  }
  const scenario = state.draft ?? DEFAULT_SCENARIO;
  return {
    ...state,
    selectedRoof: roof,
    draft: createDraftForRoof(roof, {
      coefficient: scenario.coefficient,
      capacityA: scenario.capacityA,
      capacityB: scenario.capacityB,
      initialL: scenario.initialL,
    }),
  };
}

export function setRainfall(state, rainfallMm) {
  if (!Number.isFinite(rainfallMm) || rainfallMm < 0) {
    throw new RangeError('rainfallMm must be a finite number of 0 or more');
  }
  return { ...state, rainfallMm };
}

function normalizeRow(row) {
  const required = ['id', 'label', 'areaM2', 'areaSource', 'coefficient', 'capacityA', 'capacityB', 'initialL'];
  for (const key of required) {
    if (row[key] === undefined || row[key] === null) throw new TypeError(`saved row is missing ${key}`);
  }
  for (const key of ['areaM2', 'coefficient', 'capacityA', 'capacityB', 'initialL']) {
    if (!Number.isFinite(row[key])) throw new TypeError(`saved row ${key} must be finite`);
  }
  return {
    id: String(row.id),
    label: String(row.label),
    areaM2: row.areaM2,
    areaSource: String(row.areaSource),
    osmId: row.osmId ?? null,
    coefficient: row.coefficient,
    capacityA: row.capacityA,
    capacityB: row.capacityB,
    initialL: row.initialL,
  };
}

/**
 * Add or update one roof. The same roof id is never stored twice, and the
 * comparison is limited to six roofs. Other roofs' tanks are untouched.
 */
export function upsertSaved(state, row) {
  const clean = normalizeRow(row);
  const index = state.saved.findIndex((item) => item.id === clean.id);
  if (index === -1 && state.saved.length >= MAX_SAVED_ROOFS) {
    throw new RangeError(`The comparison can hold at most ${MAX_SAVED_ROOFS} roofs. Remove one first.`);
  }
  let saved;
  if (index === -1) {
    saved = [...state.saved, clean];
  } else {
    saved = state.saved.map((item, i) => (i === index ? clean : item));
  }
  return { state: { ...state, saved }, added: index === -1 };
}

export function removeSaved(state, id) {
  return { ...state, saved: state.saved.filter((row) => row.id !== id) };
}

export function rowsEqual(a, b) {
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.areaM2 === b.areaM2 &&
    a.coefficient === b.coefficient &&
    a.capacityA === b.capacityA &&
    a.capacityB === b.capacityB &&
    a.initialL === b.initialL
  );
}

export function isDirty(state, draft) {
  const saved = findSaved(state, draft.id);
  if (!saved) return false;
  return !rowsEqual({ ...draft, areaSource: saved.areaSource }, saved);
}

/** Duplicate-safe rows with both capacity scenarios evaluated. */
export function rowsWithResults(saved, rainfallMm) {
  const seen = new Set();
  const rows = [];
  for (const row of saved) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const a = calculateEvent({
      areaM2: row.areaM2,
      rainfallMm,
      coefficient: row.coefficient,
      capacityL: row.capacityA,
      initialL: row.initialL,
    });
    const b = calculateEvent({
      areaM2: row.areaM2,
      rainfallMm,
      coefficient: row.coefficient,
      capacityL: row.capacityB,
      initialL: row.initialL,
    });
    rows.push({ ...row, a, b });
  }
  return rows;
}

/**
 * Totals sum each roof's own tank. A roof id is counted once; capacities are
 * never shared between roofs.
 */
export function totalsFor(saved, rainfallMm) {
  const rows = rowsWithResults(saved, rainfallMm);
  const total = {
    count: rows.length,
    areaM2: 0,
    capacityA: 0,
    capacityB: 0,
    initialL: 0,
    generatedL: 0,
    retainedA: 0,
    overflowA: 0,
    retainedB: 0,
    overflowB: 0,
    finalTankA: 0,
    finalTankB: 0,
  };
  for (const row of rows) {
    total.areaM2 += row.areaM2;
    total.capacityA += row.capacityA;
    total.capacityB += row.capacityB;
    total.initialL += row.initialL;
    total.generatedL += row.a.generatedL;
    total.retainedA += row.a.retainedL;
    total.overflowA += row.a.overflowL;
    total.retainedB += row.b.retainedL;
    total.overflowB += row.b.overflowL;
    total.finalTankA += row.a.finalTankL;
    total.finalTankB += row.b.finalTankL;
  }
  return total;
}
