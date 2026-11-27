import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEvent,
  parseNumber,
  validateScenario,
} from '../src/calc.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
};

test('SPEC example: 200 m2, 30 mm, C=0.8 keeps 3000 L and overflows 1800 L', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 0 });
  close(result.generatedL, 4800);
  close(result.retainedL, 3000);
  close(result.overflowL, 1800);
  close(result.finalTankL, 3000);
});

test('SPEC example: partly full tank retains only the free volume', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 1000 });
  close(result.generatedL, 4800);
  close(result.retainedL, 2000);
  close(result.overflowL, 2800);
  close(result.finalTankL, 3000);
});

test('zero rain produces zero generated, retained and overflow', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 0, coefficient: 0.8, capacityL: 3000, initialL: 500 });
  assert.deepEqual(
    [result.generatedL, result.retainedL, result.overflowL],
    [0, 0, 0],
  );
  close(result.finalTankL, 500);
});

test('full tank retains no new water', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 3000 });
  close(result.retainedL, 0);
  close(result.overflowL, 4800);
  close(result.finalTankL, 3000);
});

test('zero runoff coefficient produces no runoff', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0, capacityL: 3000, initialL: 0 });
  close(result.generatedL, 0);
  close(result.retainedL, 0);
  close(result.overflowL, 0);
});

test('zero tank capacity sends all generated water to overflow', () => {
  const result = calculateEvent({ areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 0, initialL: 0 });
  close(result.retainedL, 0);
  close(result.overflowL, 4800);
});

test('conservation holds and final tank never exceeds capacity across a grid', () => {
  const areas = [112.5, 200, 211.99, 987.654];
  const rains = [0, 0.4, 30, 120.5];
  const coefficients = [0, 0.35, 0.8, 1];
  const capacities = [0, 500, 3000, 12000];
  for (const areaM2 of areas) {
    for (const rainfallMm of rains) {
      for (const coefficient of coefficients) {
        for (const capacityL of capacities) {
          for (const initialL of [0, capacityL / 3, capacityL]) {
            const r = calculateEvent({ areaM2, rainfallMm, coefficient, capacityL, initialL });
            close(r.generatedL, r.retainedL + r.overflowL, 1e-7);
            assert.ok(r.finalTankL <= capacityL + 1e-9);
            assert.ok(r.initialL === undefined);
          }
        }
      }
    }
  }
});

test('full precision is kept internally (no intermediate rounding)', () => {
  const result = calculateEvent({ areaM2: 211.99, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 0 });
  close(result.generatedL, 5087.76);
  close(result.overflowL, 2087.76);
});

test('calculateEvent rejects invalid numeric contract inputs', () => {
  const base = { areaM2: 200, rainfallMm: 30, coefficient: 0.8, capacityL: 3000, initialL: 0 };
  const invalid = [
    { areaM2: 0 },
    { areaM2: -1 },
    { areaM2: Number.NaN },
    { rainfallMm: -1 },
    { rainfallMm: Number.POSITIVE_INFINITY },
    { coefficient: -0.1 },
    { coefficient: 1.01 },
    { capacityL: -1 },
    { initialL: -1 },
    { initialL: 3000.01 },
  ];
  for (const patch of invalid) {
    assert.throws(() => calculateEvent({ ...base, ...patch }), RangeError, JSON.stringify(patch));
  }
});

test('parseNumber accepts plain numbers and rejects empty, units and infinity', () => {
  assert.equal(parseNumber('30'), 30);
  assert.equal(parseNumber(' 0.8 '), 0.8);
  assert.equal(parseNumber('1e3'), 1000);
  assert.equal(parseNumber(211.99), 211.99);
  for (const bad of ['', '   ', '30 mm', 'abc', 'Infinity', 'NaN', '1,000', '--2', null, undefined]) {
    assert.ok(Number.isNaN(parseNumber(bad)), `should reject ${JSON.stringify(bad)}`);
  }
});

test('validateScenario accepts a complete valid scenario and exposes values', () => {
  const result = validateScenario({
    areaM2: '200',
    rainfallMm: '30',
    coefficient: '0.8',
    capacityA: '3000',
    capacityB: '6000',
    initialL: '1000',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.values, {
    areaM2: 200,
    rainfallMm: 30,
    coefficient: 0.8,
    capacityA: 3000,
    capacityB: 6000,
    initialL: 1000,
  });
});

test('validateScenario rejects empty, nonfinite, negative and out-of-range fields', () => {
  const valid = {
    areaM2: '200',
    rainfallMm: '30',
    coefficient: '0.8',
    capacityA: '3000',
    capacityB: '6000',
    initialL: '0',
  };
  const cases = [
    [{ areaM2: '' }, 'areaM2'],
    [{ areaM2: '-2' }, 'areaM2'],
    [{ areaM2: 'Infinity' }, 'areaM2'],
    [{ rainfallMm: '' }, 'rainfallMm'],
    [{ rainfallMm: '-1' }, 'rainfallMm'],
    [{ coefficient: '1.2' }, 'coefficient'],
    [{ coefficient: '-0.1' }, 'coefficient'],
    [{ capacityA: '-5' }, 'capacityA'],
    [{ capacityB: '' }, 'capacityB'],
    [{ capacityB: '500', initialL: '1000' }, 'capacityB'],
    [{ initialL: '3000.5' }, 'initialL'],
    [{ initialL: '-1' }, 'initialL'],
  ];
  for (const [patch, field] of cases) {
    const result = validateScenario({ ...valid, ...patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.ok(result.errors[field], `missing error for ${field}`);
  }
});

test('validateScenario allows zero rain, zero coefficient and a full tank', () => {
  const result = validateScenario({
    areaM2: '200',
    rainfallMm: '0',
    coefficient: '0',
    capacityA: '3000',
    capacityB: '3000',
    initialL: '3000',
  });
  assert.equal(result.ok, true);
});
