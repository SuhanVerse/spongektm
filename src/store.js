// Versioned plan store shared by the physical pages.
// Session storage preserves work across navigation and refresh in this tab;
// persistent local storage is opt-in and app-scoped. JSON is data only.

export const PLAN_VERSION = 1;
export const MAX_SAVED = 6;
const SESSION_KEY = 'spongektm.plan.v1';
const LOCAL_KEY = 'spongektm.plan.persist.v1';
const PERSIST_FLAG = 'spongektm.plan.persist-enabled.v1';

const RAW_KEYS = ['rainfallMm', 'areaM2', 'coefficient', 'capacityA', 'capacityB', 'initialL'];
const FIELDS = ['areaM2', 'coefficient', 'capacityA', 'capacityB', 'initialL'];

const text = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function roofShape(value) {
  if (!value || typeof value !== 'object') return null;
  const id = text(value.id);
  const label = text(value.label, 80);
  if (!id || !label) return null;
  const areaValue = value.mappedAreaM2 ?? value.areaM2;
  const areaM2 = areaValue === null || areaValue === undefined ? null : finite(areaValue);
  if (areaM2 !== null && areaM2 <= 0) return null;
  return {
    id,
    label,
    mappedAreaM2: areaM2,
    areaSource: text(value.areaSource, 60) || 'Manual entry (unsurveyed)',
    osmId: Number.isFinite(value.osmId) ? value.osmId : null,
  };
}

function rowShape(value) {
  if (!value || typeof value !== 'object') return null;
  const id = text(value.id);
  const label = text(value.label, 80);
  const areaSource = text(value.areaSource, 60);
  if (!id || !label || !areaSource) return null;
  const row = {
    id,
    label,
    areaSource,
    osmId: Number.isFinite(value.osmId) ? value.osmId : null,
    areaM2: finite(value.areaM2),
    coefficient: finite(value.coefficient),
    capacityA: finite(value.capacityA),
    capacityB: finite(value.capacityB),
    initialL: finite(value.initialL),
  };
  if (FIELDS.some((key) => row[key] === null)) return null;
  if (row.areaM2 <= 0 || row.coefficient < 0 || row.coefficient > 1) return null;
  if (row.capacityA < 0 || row.capacityB < 0) return null;
  if (row.initialL < 0 || row.initialL > row.capacityA || row.initialL > row.capacityB) return null;
  return row;
}

function draftShape(value, selected) {
  if (!value || typeof value !== 'object') return null;
  const draft = {
    id: text(value.id),
    label: text(value.label, 80),
    areaM2: value.areaM2 === null || value.areaM2 === undefined ? null : finite(value.areaM2),
    coefficient: finite(value.coefficient),
    capacityA: finite(value.capacityA),
    capacityB: finite(value.capacityB),
    initialL: finite(value.initialL),
  };
  if (!draft.id || draft.id !== selected.id || !draft.label) return null;
  if (draft.areaM2 !== null && draft.areaM2 <= 0) return null;
  if (draft.coefficient === null || draft.coefficient < 0 || draft.coefficient > 1) return null;
  if (draft.capacityA === null || draft.capacityA < 0) return null;
  if (draft.capacityB === null || draft.capacityB < 0) return null;
  if (draft.initialL === null || draft.initialL < 0) return null;
  if (draft.initialL > draft.capacityA || draft.initialL > draft.capacityB) return null;
  return draft;
}

function rawShape(value) {
  if (!value || typeof value !== 'object') return null;
  const raw = {};
  for (const key of RAW_KEYS) {
    const item = value[key];
    raw[key] = typeof item === 'string' ? item.slice(0, 60) : typeof item === 'number' && Number.isFinite(item) ? String(item) : '';
  }
  return raw;
}

/**
 * Strict schema for stored/imported plans. Returns a normalized copy, or null.
 * Raw draft strings are preserved so an invalid draft survives navigation.
 */
export function validatePlan(value) {
  if (!value || typeof value !== 'object' || value.v !== PLAN_VERSION) return null;
  const rainfallMm = finite(value.rainfallMm);
  if (rainfallMm === null || rainfallMm < 0) return null;
  if (!Array.isArray(value.saved) || value.saved.length > MAX_SAVED) return null;
  const saved = [];
  const ids = new Set();
  for (const item of value.saved) {
    const row = rowShape(item);
    if (!row || ids.has(row.id)) return null;
    ids.add(row.id);
    saved.push(row);
  }
  const selected = roofShape(value.selected);
  const draft = selected && draftShape(value.draft, selected);
  const raw = rawShape(value.raw);
  if (!selected || !draft || !raw) return null;
  return { v: PLAN_VERSION, rainfallMm, selected, draft, saved, raw, persistent: value.persistent === true };
}

function read(storage) {
  try {
    const textValue = storage.getItem(SESSION_KEY);
    if (!textValue) return null;
    return validatePlan(JSON.parse(textValue));
  } catch {
    return null;
  }
}

export function isPersistenceEnabled() {
  try {
    return localStorage.getItem(PERSIST_FLAG) === 'true';
  } catch {
    return false;
  }
}

export function loadPlan() {
  const session = (() => {
    try {
      const value = sessionStorage.getItem(SESSION_KEY);
      return value ? validatePlan(JSON.parse(value)) : null;
    } catch {
      return null;
    }
  })();
  if (session) return session;
  if (!isPersistenceEnabled()) return null;
  try {
    const value = localStorage.getItem(LOCAL_KEY);
    return value ? validatePlan(JSON.parse(value)) : null;
  } catch {
    return null;
  }
}

/** Save to the tab always; mirror to this device only when enabled. */
export function savePlan(plan) {
  const valid = validatePlan({ ...plan, v: PLAN_VERSION });
  if (!valid) return { ok: false, reason: 'The plan could not be serialized safely.' };
  const persistent = plan.persistent === true || isPersistenceEnabled();
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(valid));
  } catch {
    return { ok: false, reason: 'This browser blocked tab storage. Export your plan before leaving.' };
  }
  if (persistent) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(valid));
      localStorage.setItem(PERSIST_FLAG, 'true');
    } catch {
      return { ok: false, reason: 'On-device saving is unavailable; this plan is kept only for the tab.' };
    }
  }
  return { ok: true };
}

export function setPersistence(enabled, plan) {
  try {
    if (enabled) {
      localStorage.setItem(PERSIST_FLAG, 'true');
      const result = savePlan({ ...plan, persistent: true });
      return result;
    }
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(PERSIST_FLAG);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'This browser blocked on-device storage.' };
  }
}

export function clearPlan() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(PERSIST_FLAG);
    return true;
  } catch {
    return false;
  }
}

export function planJson(plan) {
  const valid = validatePlan({ ...plan, v: PLAN_VERSION });
  if (!valid) throw new Error('The plan is not valid and cannot be exported.');
  return `${JSON.stringify(valid, null, 2)}\n`;
}

export function parsePlanJson(input) {
  let value;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (value?.v !== PLAN_VERSION) {
    throw new Error('That plan uses an unsupported version.');
  }
  const plan = validatePlan(value);
  if (!plan) throw new Error('That file is not a valid SpongeKTM plan.');
  return plan;
}
