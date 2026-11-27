import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEvent } from '../src/calc.js';
import { createManualRoof, createPlanner, upsertSaved } from '../src/state.js';
import { parsePlanJson, validatePlan } from '../src/store.js';

function basePlan(overrides = {}) {
  return {
    v: 1,
    rainfallMm: 30,
    selected: {
      id: 'way/906199099',
      label: 'Roof 146',
      areaM2: 211.99,
      areaSource: 'OSM footprint estimate',
      osmId: 906199099,
    },
    draft: {
      id: 'way/906199099',
      label: 'Roof 146',
      areaM2: 211.99,
      coefficient: 0.8,
      capacityA: 3000,
      capacityB: 6000,
      initialL: 0,
    },
    saved: [],
    raw: {
      rainfallMm: '30',
      areaM2: '211.99',
      coefficient: '0.8',
      capacityA: '3000',
      capacityB: '6000',
      initialL: '0',
    },
    ...overrides,
  };
}

test('non-finite derived water balances are rejected', () => {
  assert.throws(
    () => calculateEvent({ areaM2: 1e308, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 0 }),
    /supported range/,
  );
  assert.deepEqual(
    calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 0 }),
    { generatedL: 4800, retainedL: 3000, overflowL: 1800, finalTankL: 3000, availableL: 3000 },
  );
});

test('two measured roofs keep distinct stable identities', () => {
  const first = createManualRoof('North block');
  const second = createManualRoof('South block');
  assert.notEqual(first.id, second.id);
  assert.equal(first.label, 'North block');
  let state = createPlanner(first, 30);
  state = upsertSaved(state, {
    id: first.id, label: first.label, areaM2: 100, areaSource: first.areaSource,
    coefficient: 0.8, capacityA: 3000, capacityB: 6000, initialL: 0,
  }).state;
  state = upsertSaved(state, {
    id: second.id, label: second.label, areaM2: 200, areaSource: second.areaSource,
    coefficient: 0.8, capacityA: 3000, capacityB: 6000, initialL: 0,
  }).state;
  assert.equal(state.saved.length, 2);
  assert.deepEqual(state.saved.map((row) => row.areaM2), [100, 200]);
});

test('a valid plan round-trips and preserves an invalid raw draft', () => {
  const plan = basePlan({ raw: { ...basePlan().raw, areaM2: 'not-a-number' } });
  const validated = validatePlan(plan);
  assert.ok(validated);
  assert.equal(validated.raw.areaM2, 'not-a-number');
  assert.equal(validated.rainfallMm, 30);
  assert.deepEqual(parsePlanJson(JSON.stringify(validated)), validated);
});

test('unknown versions, duplicates, over-cap and non-finite rows are rejected', () => {
  assert.equal(validatePlan({ ...basePlan(), v: 2 }), null);
  const row = {
    id: 'manual/a', label: 'A', areaM2: 100, areaSource: 'Manual entry (unsurveyed)',
    coefficient: 0.8, capacityA: 3000, capacityB: 6000, initialL: 0,
  };
  assert.equal(validatePlan(basePlan({ saved: [row, row] })), null);
  assert.equal(validatePlan(basePlan({ saved: Array.from({ length: 7 }, (_, i) => ({ ...row, id: `manual/${i}` })) })), null);
  assert.equal(validatePlan(basePlan({ saved: [{ ...row, areaM2: Number.POSITIVE_INFINITY }] })), null);
  assert.throws(() => parsePlanJson('{nope'), /valid JSON/);
  assert.throws(() => parsePlanJson('{"v":2}'), /unsupported version/);
});

test('stored plans require matching selected and draft identities', () => {
  const plan = basePlan();
  plan.draft = { ...plan.draft, id: 'way/other' };
  assert.equal(validatePlan(plan), null);
});
