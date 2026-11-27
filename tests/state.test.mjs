import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SAVED_ROOFS,
  createPlanner,
  isDirty,
  removeSaved,
  rowsWithResults,
  selectRoof,
  setRainfall,
  totalsFor,
  upsertSaved,
} from '../src/state.js';

const roof = (n) => ({
  id: `way/${900 + n}`,
  label: `Roof ${String(n).padStart(3, '0')}`,
  mappedAreaM2: 200,
  areaSource: 'OSM footprint estimate',
  osmId: 900 + n,
});

const row = (n, patch = {}) => ({
  id: roof(n).id,
  label: roof(n).label,
  areaM2: 200,
  areaSource: 'OSM footprint estimate',
  coefficient: 0.8,
  capacityA: 3000,
  capacityB: 6000,
  initialL: 0,
  ...patch,
});

test('planner starts with one selected roof, 30 mm and no saved rows', () => {
  const planner = createPlanner(roof(1));
  assert.equal(planner.rainfallMm, 30);
  assert.equal(planner.saved.length, 0);
  assert.equal(planner.draft.id, roof(1).id);
});

test('saving a roof twice updates it instead of duplicating', () => {
  let planner = createPlanner(roof(1));
  let result = upsertSaved(planner, row(1));
  planner = result.state;
  assert.equal(result.added, true);
  assert.equal(planner.saved.length, 1);

  result = upsertSaved(planner, row(1, { capacityA: 5000 }));
  planner = result.state;
  assert.equal(result.added, false);
  assert.equal(planner.saved.length, 1);
  assert.equal(planner.saved[0].capacityA, 5000);
});

test('comparison holds at most six unique roofs', () => {
  let planner = createPlanner(roof(1));
  for (let n = 1; n <= MAX_SAVED_ROOFS; n += 1) {
    planner = upsertSaved(planner, row(n)).state;
  }
  assert.equal(planner.saved.length, 6);
  assert.throws(() => upsertSaved(planner, row(7)), /at most 6/);
  // Updating an existing roof is still allowed at the limit.
  planner = upsertSaved(planner, row(3, { capacityA: 4000 })).state;
  assert.equal(planner.saved.length, 6);
  assert.equal(planner.saved.find((item) => item.id === roof(3).id).capacityA, 4000);
});

test('removing a roof leaves the others untouched', () => {
  let planner = createPlanner(roof(1));
  planner = upsertSaved(planner, row(1)).state;
  planner = upsertSaved(planner, row(2)).state;
  planner = removeSaved(planner, roof(1).id);
  assert.deepEqual(planner.saved.map((item) => item.id), [roof(2).id]);
});

test('shared rainfall immediately changes every saved row and the totals', () => {
  let planner = createPlanner(roof(1));
  planner = upsertSaved(planner, row(1)).state;
  planner = upsertSaved(planner, row(2, { areaM2: 100 })).state;

  const at30 = totalsFor(planner.saved, 30);
  assert.equal(at30.generatedL, 4800 + 2400);
  assert.equal(at30.retainedA, 3000 + 2400);
  assert.equal(at30.overflowA, 1800);

  planner = setRainfall(planner, 0);
  const atZero = totalsFor(planner.saved, planner.rainfallMm);
  assert.equal(atZero.generatedL, 0);
  assert.equal(atZero.retainedA, 0);
  assert.equal(atZero.overflowA, 0);

  planner = setRainfall(planner, 60);
  const at60 = totalsFor(planner.saved, planner.rainfallMm);
  assert.equal(at60.generatedL, (4800 + 2400) * 2);
});

test('totals use one independent tank per roof and never share capacity', () => {
  const saved = [row(1), row(2)];
  const totals = totalsFor(saved, 30);
  // Each 200 m2 roof generates 4800 L, each has a separate 3000 L tank.
  assert.equal(totals.count, 2);
  assert.equal(totals.capacityA, 6000);
  assert.equal(totals.generatedL, 9600);
  assert.equal(totals.retainedA, 6000);
  assert.equal(totals.overflowA, 3600);
});

test('rowsWithResults defensively counts a repeated roof id once', () => {
  const rows = rowsWithResults([row(1), row(1, { capacityA: 9999 })], 30);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].capacityA, 3000);
});

test('scenario B is evaluated with its own tank capacity', () => {
  const [result] = rowsWithResults([row(1)], 30);
  assert.equal(result.a.retainedL, 3000);
  assert.equal(result.a.overflowL, 1800);
  assert.equal(result.b.retainedL, 4800);
  assert.equal(result.b.overflowL, 0);
  assert.equal(result.b.finalTankL, 4800);
});

test('selecting a saved roof restores saved inputs; a new roof keeps the scenario', () => {
  let planner = createPlanner(roof(1));
  planner = upsertSaved(planner, row(1, { coefficient: 0.55, capacityA: 4200, capacityB: 7100, initialL: 200 })).state;
  planner = selectRoof(planner, roof(1));
  assert.equal(planner.draft.coefficient, 0.55);
  assert.equal(planner.draft.capacityA, 4200);
  assert.equal(planner.draft.initialL, 200);

  planner = selectRoof(planner, roof(2));
  assert.equal(planner.draft.id, roof(2).id);
  assert.equal(planner.draft.areaM2, 200);
  assert.equal(planner.draft.coefficient, 0.55);
  assert.equal(planner.draft.capacityB, 7100);
});

test('dirty detection follows edits to a saved roof', () => {
  let planner = createPlanner(roof(1));
  planner = upsertSaved(planner, row(1)).state;
  const draft = { ...row(1) };
  assert.equal(isDirty(planner, draft), false);
  assert.equal(isDirty(planner, { ...draft, capacityA: 3500 }), true);
  assert.equal(isDirty(planner, { ...draft, areaM2: 210 }), true);
  assert.equal(isDirty(planner, { ...draft, coefficient: 0.7 }), true);
});

test('setRainfall rejects invalid shared rainfall', () => {
  const planner = createPlanner(roof(1));
  assert.throws(() => setRainfall(planner, -1), RangeError);
  assert.throws(() => setRainfall(planner, Number.NaN), RangeError);
});
