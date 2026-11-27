// Event water balance for one roof and one storm.
// Contract: SPEC.md "Calculation contract". Full precision internally; display rounds.

export const FIELD_ORDER = ['areaM2', 'rainfallMm', 'coefficient', 'capacityA', 'capacityB', 'initialL'];

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Parse a form value strictly. Empty strings, units, "Infinity" and
 * partially numeric strings are rejected rather than coerced.
 */
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NaN;
  if (typeof raw !== 'string') return Number.NaN;
  const text = raw.trim();
  if (text === '' || !NUMBER_PATTERN.test(text)) return Number.NaN;
  const value = Number(text);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function calculateEvent({ areaM2, rainfallMm, coefficient, capacityL, initialL }) {
  const inputs = { areaM2, rainfallMm, coefficient, capacityL, initialL };
  for (const [name, value] of Object.entries(inputs)) {
    if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number`);
  }
  if (!(areaM2 > 0)) throw new RangeError('areaM2 must be greater than 0');
  if (rainfallMm < 0) throw new RangeError('rainfallMm must be 0 or more');
  if (coefficient < 0 || coefficient > 1) throw new RangeError('coefficient must be between 0 and 1');
  if (capacityL < 0) throw new RangeError('capacityL must be 0 or more');
  if (initialL < 0 || initialL > capacityL) throw new RangeError('initialL must be between 0 and capacityL');

  const generatedL = areaM2 * rainfallMm * coefficient;
  const availableL = capacityL - initialL;
  const retainedL = Math.min(generatedL, availableL);
  const overflowL = Math.max(generatedL - availableL, 0);
  const finalTankL = initialL + retainedL;

  // Finite inputs can still overflow when multiplied. Reject before display,
  // saving, charting or export can consume a non-finite derived value.
  const derived = [generatedL, availableL, retainedL, overflowL, finalTankL];
  if (!derived.every(Number.isFinite)) {
    throw new RangeError('These values exceed the supported range; use a smaller area, rainfall or tank size.');
  }

  return { generatedL, retainedL, overflowL, finalTankL, availableL };
}

const MESSAGES = {
  areaM2: {
    empty: 'Enter a roof area.',
    invalid: 'Roof area must be a finite number.',
    range: 'Roof area must be greater than 0 m².',
  },
  rainfallMm: {
    empty: 'Enter rainfall for this storm.',
    invalid: 'Rainfall must be a finite number.',
    range: 'Rainfall cannot be negative.',
  },
  coefficient: {
    empty: 'Enter a runoff coefficient.',
    invalid: 'Runoff coefficient must be a number.',
    range: 'Runoff coefficient must be between 0 and 1.',
  },
  capacityA: {
    empty: 'Enter a tank capacity.',
    invalid: 'Tank capacity must be a finite number.',
    range: 'Tank capacity must be 0 L or more.',
  },
  capacityB: {
    empty: 'Enter a comparison tank capacity.',
    invalid: 'Comparison tank capacity must be a finite number.',
    range: 'Comparison tank capacity must be 0 L or more.',
  },
  initialL: {
    empty: 'Enter the water already stored.',
    invalid: 'Stored water must be a finite number.',
    range: 'Stored water must be between 0 L and the tank capacity.',
  },
};

function fieldError(field, raw, value, validRange) {
  const messages = MESSAGES[field];
  if (raw === '' || raw === null || raw === undefined) return messages.empty;
  if (!Number.isFinite(value)) return messages.invalid;
  if (!validRange(value)) return messages.range;
  return null;
}

/**
 * Validate raw form strings (or numbers) for one roof scenario.
 * `capacityB` is the comparison tank; all other values feed both scenarios.
 */
export function validateScenario(raw) {
  const values = {
    areaM2: parseNumber(raw.areaM2),
    rainfallMm: parseNumber(raw.rainfallMm),
    coefficient: parseNumber(raw.coefficient),
    capacityA: parseNumber(raw.capacityA),
    capacityB: parseNumber(raw.capacityB),
    initialL: parseNumber(raw.initialL),
  };
  const errors = {};

  const checks = {
    areaM2: (v) => v > 0,
    rainfallMm: (v) => v >= 0,
    coefficient: (v) => v >= 0 && v <= 1,
    capacityA: (v) => v >= 0,
    capacityB: (v) => v >= 0,
    initialL: (v) => v >= 0 && v <= values.capacityA,
  };

  for (const field of FIELD_ORDER) {
    const rawValue = raw[field];
    const error = fieldError(field, rawValue, values[field], checks[field]);
    if (error) errors[field] = error;
  }

  // Scenario B must also be able to hold the shared starting contents.
  if (
    !errors.capacityB &&
    !errors.initialL &&
    Number.isFinite(values.capacityB) &&
    Number.isFinite(values.initialL) &&
    values.initialL > values.capacityB
  ) {
    errors.capacityB = 'Scenario B capacity must be at least the water already stored.';
  }

  return { ok: Object.keys(errors).length === 0, values, errors };
}

/** Round only for display. */
export function formatLitres(value) {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value);
}

export function formatMetres(value) {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value);
}
