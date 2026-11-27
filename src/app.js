import {
  FIELD_ORDER,
  calculateEvent,
  formatLitres,
  parseNumber,
  validateScenario,
} from './calc.js';
import {
  MAX_SAVED_ROOFS,
  createManualRoof,
  createPlanner,
  findSaved,
  removeSaved,
  rowsEqual,
  rowsWithResults,
  savedRowToRoof,
  selectRoof,
  totalsFor,
  upsertSaved,
} from './state.js';
import { buildComparisonCsv, comparisonFilename } from './csv.js';
import { createAngledMap } from './angled-map.js';
import { isPersistenceEnabled, loadPlan, savePlan } from './store.js';

const $ = (id) => document.getElementById(id);

const FALLBACK_ROOF = {
  id: 'way/906199099',
  label: 'Roof 146',
  mappedAreaM2: 211.99,
  areaSource: 'OSM footprint estimate',
  osmId: 906199099,
  feature: null,
  layer: null,
};

const isManualId = (id) => id === 'manual' || String(id).startsWith('manual/');

const FIELD_TO_RAW = {
  rainfall: 'rainfallMm',
  area: 'areaM2',
  coefficient: 'coefficient',
  capacityA: 'capacityA',
  capacityB: 'capacityB',
  initial: 'initialL',
};

const ERROR_FOR = {
  areaM2: 'areaError',
  rainfallMm: 'rainfallError',
  coefficient: 'coefficientError',
  capacityA: 'capacityAError',
  capacityB: 'capacityBError',
  initialL: 'initialError',
};

const INPUT_FOR = {
  areaM2: 'area',
  rainfallMm: 'rainfall',
  coefficient: 'coefficient',
  capacityA: 'capacityA',
  capacityB: 'capacityB',
  initialL: 'initial',
};

const areaFormatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const mmFormatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

let planner = createPlanner(FALLBACK_ROOF, 30);
let raw = {
  rainfallMm: '30',
  areaM2: String(FALLBACK_ROOF.mappedAreaM2),
  coefficient: '0.8',
  capacityA: '3000',
  capacityB: '6000',
  initialL: '0',
};

const restoredPlan = loadPlan();
if (restoredPlan) {
  planner = {
    rainfallMm: restoredPlan.rainfallMm,
    selectedRoof: restoredPlan.selected,
    draft: restoredPlan.draft,
    saved: restoredPlan.saved,
  };
  raw = restoredPlan.raw;
}

let roofs = [];
let roofById = new Map();
let featureRoof = new Map();
let listButtons = new Map();
let buildingsGeoJson = null;
let roadsGeoJson = null;
let map = null;
let leaflet = null;
let buildingLayer = null;
let mapReady = false;
let tileFailed = false;
let mapColorTimer = 0;
let lastDirty = false;
let dataDateIso = '2026-11-24';
let dataDateLabel = '24 Nov 2026';
let releaseInfo = null;
let angledMap = null;
let angledFailed = false;
let currentMapView = 'angled';
let geoMapError = '';
let dataLoading = false;
let mapPendingTimer = 0;

function formatArea(value) {
  return Number.isFinite(value) ? areaFormatter.format(value) : '—';
}

function formatMm(value) {
  return mmFormatter.format(value);
}

function numText(value) {
  return Number.isFinite(value) ? String(value) : '';
}

let planSaveTimer = 0;

function planSnapshot() {
  const validation = validateScenario(raw);
  const values = validation.ok ? validation.values : null;
  const roof = planner.selectedRoof;
  const draft = values
    ? {
        id: roof.id,
        label: roof.label,
        areaM2: values.areaM2,
        coefficient: values.coefficient,
        capacityA: values.capacityA,
        capacityB: values.capacityB,
        initialL: values.initialL,
      }
    : planner.draft;
  const rain = parseNumber(raw.rainfallMm);
  return {
    v: 1,
    rainfallMm: Number.isFinite(rain) && rain >= 0 ? rain : planner.rainfallMm ?? 30,
    selected: {
      id: roof.id,
      label: roof.label,
      areaM2: roof.mappedAreaM2 ?? null,
      areaSource: roof.areaSource ?? 'OSM footprint estimate',
      osmId: roof.osmId ?? null,
    },
    draft,
    saved: planner.saved,
    raw,
    persistent: isPersistenceEnabled(),
  };
}

function persistNow() {
  const result = savePlan(planSnapshot());
  const note = $('storageNote');
  if (note) {
    note.hidden = result.ok;
    if (!result.ok) note.textContent = result.reason;
  }
}

function persistSoon() {
  window.clearTimeout(planSaveTimer);
  planSaveTimer = window.setTimeout(persistNow, 150);
}

function updateNavCount() {
  const count = $('navSavedCount');
  if (!count) return;
  const total = planner.saved.length;
  count.hidden = total === 0;
  count.textContent = String(total);
}

function announce(message, kind = 'info') {
  const status = $('status');
  status.textContent = message;
  status.dataset.kind = kind;
}

function updateSelectedState(saved, dirty) {
  const state = $('selectedState');
  const text = $('selectedStateText');
  if (!state || !text) return;
  if (!saved) {
    state.dataset.state = 'new';
    text.textContent = 'Not in comparison yet';
  } else if (dirty) {
    state.dataset.state = 'dirty';
    text.textContent = 'Saved · edited, update pending';
  } else {
    state.dataset.state = 'saved';
    text.textContent = 'Saved in comparison';
  }
}

function syncInputsFromRaw() {
  for (const [inputId, rawKey] of Object.entries(FIELD_TO_RAW)) {
    const input = $(inputId);
    if (input.value !== raw[rawKey]) input.value = raw[rawKey];
  }
}

function setMapStatus(message, kind = 'info') {
  const status = $('mapStatus');
  const text = $('mapStatusText');
  if (text) text.textContent = message;
  else status.textContent = message;
  status.dataset.kind = kind;
}

function beginMapPending() {
  const shell = $('mapShell');
  shell.setAttribute('aria-busy', 'true');
  $('mapRetry').hidden = true;
  $('roofCount').textContent = 'Loading mapped roofs…';
  setMapStatus('Loading mapped roofs…', 'info');
  window.clearTimeout(mapPendingTimer);
  mapPendingTimer = window.setTimeout(() => {
    if (shell.getAttribute('aria-busy') === 'true') {
      setMapStatus('Still loading mapped roofs — the roof list and measured area still work.', 'info');
    }
  }, 2500);
}

function endMapPending(failed = false) {
  window.clearTimeout(mapPendingTimer);
  mapPendingTimer = 0;
  $('mapShell').removeAttribute('aria-busy');
  $('mapRetry').hidden = !failed;
}

function areaSourceFor(values, valid = true) {
  const roof = planner.selectedRoof;
  if (isManualId(roof.id)) return 'Manual entry (unsurveyed)';
  if (!valid) return roof.areaSource ?? 'OSM footprint estimate';
  if (Number.isFinite(roof.mappedAreaM2) && Math.abs(values.areaM2 - roof.mappedAreaM2) < 1e-6) {
    return 'OSM footprint estimate';
  }
  return 'Manual area override';
}

function currentRow(values) {
  const roof = planner.selectedRoof;
  return {
    id: roof.id,
    label: roof.label,
    osmId: roof.osmId ?? null,
    areaM2: values.areaM2,
    areaSource: areaSourceFor(values),
    coefficient: values.coefficient,
    capacityA: values.capacityA,
    capacityB: values.capacityB,
    initialL: values.initialL,
  };
}

function render() {
  const validation = validateScenario(raw);
  const values = validation.values;
  renderErrors(validation);
  renderSelection(validation, values);
  renderSummary(validation, values);
  renderChart(validation, values);
  renderSaveState(validation, values);
  renderSaved(validation, values);
  updateAngledSelection(validation, values);
  scheduleMapColors();
  persistSoon();
  updateNavCount();
}

function renderErrors(validation) {
  for (const field of FIELD_ORDER) {
    const error = validation.errors[field];
    const errorNode = $(ERROR_FOR[field]);
    const input = $(INPUT_FOR[field]);
    errorNode.hidden = !error;
    errorNode.textContent = error ?? '';
    if (error) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function renderSelection(validation, values) {
  const roof = planner.selectedRoof;
  const manual = isManualId(roof.id);
  $('selectedHeading').textContent = roof.label;
  $('coverageChip').textContent = manual ? 'Manual area' : 'Pilot coverage';
  $('selectedMeta').textContent = manual
    ? 'No mapped identity'
    : roof.osmId
      ? `OSM way ${roof.osmId}`
      : 'Mapped pilot footprint';
  $('areaSourceLabel').textContent = areaSourceFor(values, validation.ok);
  $('selectedAreaValue').textContent = formatArea(values.areaM2);
  if ($('manualNameWrap')) {
    $('manualNameWrap').hidden = !manual;
    if (manual && document.activeElement !== $('manualName')) $('manualName').value = roof.label;
  }

  const select = $('roofSelect');
  const desired = manual ? '__manual' : roof.id;
  if (select.value !== desired) {
    const available = [...select.options].some((option) => option.value === desired);
    if (available) select.value = desired;
  }
}

function renderSummary(validation, values) {
  const { ok } = validation;
  const example = ok && values.rainfallMm === 30;
  $('stormLabel').textContent = ok
    ? `One ${formatMm(values.rainfallMm)} mm ${example ? 'example storm' : 'storm'} · Scenario A tank`
    : 'Fix the highlighted inputs to see the water balance.';

  $('rainfallHelp').textContent = example
    ? 'Example depth for one event, not a rate. This rainfall applies to every saved roof.'
    : 'Depth for one event, not a rate. This rainfall applies to every saved roof.';

  if (!ok) {
    $('generatedValue').textContent = '—';
    $('retainedValue').textContent = '—';
    $('overflowValue').textContent = '—';
    return;
  }

  const a = calculateEvent({
    areaM2: values.areaM2,
    rainfallMm: values.rainfallMm,
    coefficient: values.coefficient,
    capacityL: values.capacityA,
    initialL: values.initialL,
  });
  $('generatedValue').textContent = formatLitres(a.generatedL);
  $('retainedValue').textContent = formatLitres(a.retainedL);
  $('overflowValue').textContent = formatLitres(a.overflowL);
}

function scenarioResult(values, capacityL) {
  return calculateEvent({
    areaM2: values.areaM2,
    rainfallMm: values.rainfallMm,
    coefficient: values.coefficient,
    capacityL,
    initialL: values.initialL,
  });
}

function applyBar(retainedNode, overflowNode, barNode, retained, overflow, generated) {
  const valid = generated > 0;
  retainedNode.style.width = valid ? `${(retained / generated) * 100}%` : '0%';
  overflowNode.style.width = valid ? `${(overflow / generated) * 100}%` : '0%';
  barNode.classList.toggle('is-empty', !valid);
}

function renderChart(validation, values) {
  const chart = $('chart');
  if (!validation.ok) {
    applyBar($('retainedBarA'), $('overflowBarA'), $('barA'), 0, 0, 0);
    applyBar($('retainedBarB'), $('overflowBarB'), $('barB'), 0, 0, 0);
    $('barA').classList.remove('is-empty');
    $('barB').classList.remove('is-empty');
    $('capALabel').textContent = '—';
    $('capBLabel').textContent = '—';
    $('scenarioAText').textContent = 'Enter valid inputs to compare tanks.';
    $('scenarioBText').textContent = 'Enter valid inputs to compare tanks.';
    chart.setAttribute('aria-label', 'Enter valid inputs to compare two storage scenarios.');
    return;
  }

  const a = scenarioResult(values, values.capacityA);
  const b = scenarioResult(values, values.capacityB);
  applyBar($('retainedBarA'), $('overflowBarA'), $('barA'), a.retainedL, a.overflowL, a.generatedL);
  applyBar($('retainedBarB'), $('overflowBarB'), $('barB'), b.retainedL, b.overflowL, b.generatedL);
  $('capALabel').textContent = `${formatLitres(values.capacityA)} L tank`;
  $('capBLabel').textContent = `${formatLitres(values.capacityB)} L tank`;

  const sentence = (result, capacity) =>
    result.generatedL === 0
      ? `0 L generated · tank stays at ${formatLitres(result.finalTankL)} L of ${formatLitres(capacity)} L`
      : `${formatLitres(result.retainedL)} L retained · ${formatLitres(result.overflowL)} L overflow · tank ends at ${formatLitres(result.finalTankL)} L of ${formatLitres(capacity)} L`;

  $('scenarioAText').textContent = sentence(a, values.capacityA);
  $('scenarioBText').textContent = sentence(b, values.capacityB);
  chart.setAttribute(
    'aria-label',
    `From ${formatLitres(a.generatedL)} litres generated: Scenario A retains ${formatLitres(a.retainedL)} and overflows ${formatLitres(a.overflowL)}. Scenario B retains ${formatLitres(b.retainedL)} and overflows ${formatLitres(b.overflowL)}.`,
  );
}

function renderSaveState(validation, values) {
  const saved = findSaved(planner, planner.selectedRoof.id);
  let dirty = false;
  if (saved) {
    if (!validation.ok) dirty = true;
    else {
      const row = currentRow(values);
      dirty = !(rowsEqual(row, saved) && row.areaSource === saved.areaSource);
    }
  }
  lastDirty = dirty;
  $('dirtyChip').hidden = !dirty;
  updateSelectedState(saved, dirty);
  $('saveButton').textContent = saved ? 'Update comparison' : 'Add to comparison';

  const atLimit = !saved && planner.saved.length >= MAX_SAVED_ROOFS;
  if (atLimit) {
    $('saveHelp').textContent = `Comparison is full (${MAX_SAVED_ROOFS} roofs). Remove one to add another.`;
  } else if (saved && dirty) {
    $('saveHelp').textContent = 'Unsaved edits. Update to apply them to the saved row; rainfall is already shared.';
  } else if (saved) {
    $('saveHelp').textContent = 'Saved with these inputs. Rainfall changes still recalculate every row.';
  } else {
    $('saveHelp').textContent = `Up to ${MAX_SAVED_ROOFS} unique roofs. Each keeps its own area, coefficient and tanks.`;
  }
}

function makeCell(text, options = {}) {
  const td = document.createElement('td');
  td.textContent = text;
  if (options.className) td.className = options.className;
  return td;
}

function renderSaved(validation, values) {
  if (!$('comparisonTable')) {
    updateNavCount();
    return;
  }
  const rainfallValue = parseNumber(raw.rainfallMm);
  const rainfallOk = Number.isFinite(rainfallValue) && rainfallValue >= 0;
  const rows = rainfallOk ? rowsWithResults(planner.saved, rainfallValue) : planner.saved.map((row) => ({ ...row, a: null, b: null }));
  const total = rainfallOk ? totalsFor(planner.saved, rainfallValue) : null;
  const savedCount = planner.saved.length;

  const rainLabel = rainfallOk
    ? `${formatMm(rainfallValue)} mm${rainfallValue === 30 ? ' (example)' : ''}`
    : 'invalid rainfall';
  $('savedCaption').textContent = rainfallOk
    ? `Shared storm rainfall: ${rainLabel} · ${savedCount} of ${MAX_SAVED_ROOFS} roofs saved · changing rainfall recalculates every row.`
    : `Shared storm rainfall: ${rainLabel}. Enter a valid rainfall to recalculate ${savedCount} saved roof${savedCount === 1 ? '' : 's'}.`;

  const table = $('comparisonTable');
  const empty = $('emptyComparison');
  const body = $('comparisonBody');
  const foot = $('comparisonFoot');
  body.replaceChildren();
  foot.replaceChildren();
  table.hidden = savedCount === 0;
  empty.hidden = savedCount > 0;

  if (savedCount === 0) {
    $('totalsNote').textContent = 'Totals add one independent tank per roof; a roof is never counted twice.';
    return;
  }

  for (const row of rows) {
    const tr = document.createElement('tr');
    if (row.id === planner.selectedRoof.id) {
      tr.classList.add('is-selected');
      if (lastDirty) tr.classList.add('is-edited');
    }

    const th = document.createElement('th');
    th.scope = 'row';
    const name = document.createElement('span');
    name.className = 'roof-name';
    name.textContent = row.label;
    const meta = document.createElement('span');
    meta.className = 'roof-meta';
    meta.textContent = `${formatArea(row.areaM2)} m² · ${row.areaSource}`;
    th.append(name, meta);
    if (row.id === planner.selectedRoof.id && lastDirty) {
      const edited = document.createElement('span');
      edited.className = 'roof-meta row-edited';
      edited.textContent = ' · Edited — not yet applied';
      th.append(edited);
    }
    tr.append(th);

    tr.append(makeCell(String(row.coefficient)));
    tr.append(makeCell(formatLitres(row.initialL)));
    tr.append(makeCell(`${formatLitres(row.capacityA)} / ${formatLitres(row.capacityB)}`));
    tr.append(makeCell(rainfallOk ? formatLitres(row.a.generatedL) : '—'));
    tr.append(makeCell(rainfallOk ? `${formatLitres(row.a.retainedL)} / ${formatLitres(row.b.retainedL)}` : '—'));
    tr.append(makeCell(rainfallOk ? `${formatLitres(row.a.overflowL)} / ${formatLitres(row.b.overflowL)}` : '—'));

    const actions = document.createElement('td');
    actions.className = 'row-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'button button-secondary button-small';
    edit.textContent = 'Load';
    edit.setAttribute('aria-label', `Load ${row.label} into the planner`);
    edit.addEventListener('click', () => loadSavedRow(row));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-quiet button-small';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${row.label} from the comparison`);
    remove.addEventListener('click', () => removeRow(row));
    actions.append(edit, remove);
    tr.append(actions);
    body.append(tr);
  }

  if (total) {
    const tr = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = `Totals (${total.count} roof${total.count === 1 ? '' : 's'})`;
    tr.append(label);
    tr.append(makeCell(''));
    tr.append(makeCell(formatLitres(total.initialL)));
    tr.append(makeCell(`${formatLitres(total.capacityA)} / ${formatLitres(total.capacityB)}`));
    tr.append(makeCell(formatLitres(total.generatedL)));
    tr.append(makeCell(`${formatLitres(total.retainedA)} / ${formatLitres(total.retainedB)}`));
    tr.append(makeCell(`${formatLitres(total.overflowA)} / ${formatLitres(total.overflowB)}`));
    tr.append(makeCell(''));
    foot.append(tr);
    $('totalsNote').textContent = `Totals add one independent tank per roof; no roof is counted twice. Scenario A total capacity ${formatLitres(total.capacityA)} L; Scenario B ${formatLitres(total.capacityB)} L.`;
  } else {
    $('totalsNote').textContent = 'Enter a valid rainfall to recalculate all saved rows and their totals.';
  }

  updatePrintMeta();
}

function updatePrintMeta() {
  if (!$('printMeta')) return;
  const rainfallValue = parseNumber(raw.rainfallMm);
  const rain = Number.isFinite(rainfallValue) && rainfallValue >= 0 ? `${formatMm(rainfallValue)} mm` : 'invalid';
  const generated = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const dirtyNote = lastDirty ? ' · Unsaved edits are not included' : '';
  $('printMeta').textContent = `Shared storm rainfall: ${rain} · Data: ${dataDateLabel} · ${planner.saved.length} roof${planner.saved.length === 1 ? '' : 's'}${dirtyNote} · © OpenStreetMap contributors (ODbL 1.0) · Generated ${generated}`;
}

function saveCurrent() {
  const validation = validateScenario(raw);
  if (!validation.ok) {
    announce('Fix the highlighted inputs before saving this comparison.', 'error');
    focusFirstInvalid(validation);
    return;
  }
  const row = currentRow(validation.values);
  try {
    const result = upsertSaved(planner, row);
    planner = result.state;
    announce(
      `${row.label} ${result.added ? 'added to' : 'updated in'} the comparison. Rainfall is shared across every row.`,
      'success',
    );
    render();
    persistNow();
    updateNavCount();
  } catch (error) {
    announce(error.message, 'error');
  }
}

function focusInput(input, options) {
  const details = input.closest('details');
  if (details) details.open = true;
  input.focus(options);
}

function focusFirstInvalid(validation) {
  for (const field of FIELD_ORDER) {
    if (validation.errors[field]) {
      focusInput($(INPUT_FOR[field]));
      return;
    }
  }
}

function removeRow(row) {
  planner = removeSaved(planner, row.id);
  render();
  $('savedHeading').focus({ preventScroll: true });
  announce(`${row.label} removed from the comparison.`, 'info');
}

function loadSavedRow(row) {
  const roof = roofById.get(row.id) ?? savedRowToRoof(row);
  chooseRoof(roof, { announce: false });
  $('selectedHeading').scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  focusInput($('area'), { preventScroll: true });
  announce(`${row.label} loaded into the planner. Update comparison to apply edits.`, 'info');
}

function chooseRoof(roof, { announceSelection = false } = {}) {
  const validation = validateScenario(raw);
  if (validation.ok) {
    planner = {
      ...planner,
      draft: {
        ...planner.draft,
        coefficient: validation.values.coefficient,
        capacityA: validation.values.capacityA,
        capacityB: validation.values.capacityB,
        initialL: validation.values.initialL,
      },
    };
  }
  const hadSaved = findSaved(planner, roof.id) !== null;
  planner = selectRoof(planner, roof);
  const draft = planner.draft;

  raw.coefficient = numText(draft.coefficient);
  raw.capacityA = numText(draft.capacityA);
  raw.capacityB = numText(draft.capacityB);
  raw.initialL = numText(draft.initialL);
  if (isManualId(roof.id) && !hadSaved) {
    raw.areaM2 = '';
  } else {
    raw.areaM2 = draft.areaM2 === null || draft.areaM2 === undefined ? '' : numText(draft.areaM2);
  }

  syncInputsFromRaw();
  render();
  syncListSelection();
  updateMapSelection();
  if (announceSelection) {
    announce(`Selected ${roof.label}.`, 'info');
  }
}

function focusManualFields() {
  $('roofDetails').open = true;
  const name = $('manualName');
  if (name) {
    focusInput(name);
    name.select();
  } else {
    focusInput($('area'));
  }
}

function enterManualArea(message) {
  if (isManualId(planner.selectedRoof.id)) {
    $('roofDetails').open = true;
    focusInput($('area'));
    $('area').select();
    if (message) announce(message, 'info');
    return;
  }
  chooseRoof(createManualRoof(), { announceSelection: false });
  focusManualFields();
  announce(message ?? 'Measured roof selected. Name it and enter the measured area; this is not a mapped estimate.', 'info');
}

function newManualRoof() {
  chooseRoof(createManualRoof(), { announceSelection: false });
  focusManualFields();
  announce('New measured roof. Name it and enter its area; saved measured roofs keep separate identities.', 'info');
}

function refreshRoofSelect() {
  const select = $('roofSelect');
  select.replaceChildren();
  const fragment = document.createDocumentFragment();
  const selected = planner.selectedRoof;
  const choices = roofs.length > 0 ? [...roofs] : [FALLBACK_ROOF];
  if (!isManualId(selected.id) && roofs.length > 0 && !choices.some((roof) => roof.id === selected.id)) {
    choices.push(selected);
  }
  for (const roof of choices) {
    const option = document.createElement('option');
    option.value = roof.id;
    option.textContent = `${roof.label} — ${formatArea(roof.mappedAreaM2)} m²`;
    fragment.append(option);
  }
  const manual = document.createElement('option');
  manual.value = '__manual';
  manual.textContent = 'Measured roof…';
  fragment.append(manual);
  select.append(fragment);
  select.value = isManualId(selected.id) ? '__manual' : selected.id;
}

function refreshRoofList() {
  const list = $('roofList');
  list.replaceChildren();
  listButtons.clear();
  const fragment = document.createDocumentFragment();

  for (const roof of roofs) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.roofId = roof.id;
    button.setAttribute('aria-current', roof.id === planner.selectedRoof.id ? 'true' : 'false');
    const label = document.createElement('span');
    label.textContent = roof.label;
    const area = document.createElement('span');
    area.className = 'roof-area';
    area.textContent = `${formatArea(roof.mappedAreaM2)} m²`;
    button.append(label, area);
    button.addEventListener('click', () => {
      chooseRoof(roof);
      announce(`Selected ${roof.label}, ${formatArea(roof.mappedAreaM2)} square metre mapped footprint.`, 'info');
    });
    listButtons.set(roof.id, button);
    item.append(button);
    fragment.append(item);
  }
  list.append(fragment);
  applyRoofFilter();
  syncListSelection();
}

function applyRoofFilter() {
  const query = $('roofFilter').value.trim().toLowerCase();
  let visible = 0;
  for (const [id, button] of listButtons) {
    const roof = roofById.get(id);
    if (!roof) continue;
    const haystack = `${roof.label} ${roof.osmId ?? ''} ${roof.id}`.toLowerCase();
    const match = !query || haystack.includes(query);
    button.parentElement.hidden = !match;
    if (match) visible += 1;
  }
  const note = $('roofListNote');
  if (roofs.length === 0) {
    $('roofCount').textContent = 'Footprints unavailable';
    note.hidden = false;
    note.textContent = 'The pilot footprints could not be loaded. The calculator still works: use manual area entry.';
  } else {
    $('roofCount').textContent = `${visible} of ${roofs.length} mapped roofs${query ? ' (filtered)' : ''}`;
    note.hidden = visible > 0;
    note.textContent = 'No mapped roofs match that filter. Clear it or enter an area manually.';
  }
}

function syncListSelection() {
  for (const [id, button] of listButtons) {
    button.setAttribute('aria-current', id === planner.selectedRoof.id ? 'true' : 'false');
  }
  const selected = listButtons.get(planner.selectedRoof.id);
  const list = $('roofList');
  if (selected && list) {
    const top = selected.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + selected.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - 8);
    }
  }
}

function scheduleMapColors() {
  if (!mapReady) return;
  window.clearTimeout(mapColorTimer);
  mapColorTimer = window.setTimeout(updateMapColors, 90);
}

function shadeForRatio(ratio) {
  // Warm retained-share ramp; keep in step with the .legend-low/mid/high swatches.
  const lightness = Math.round(86 - ratio * 38);
  return `hsl(14 22% ${lightness}%)`;
}

function mapStyleFor(roof, values) {
  const selected = roof.id === planner.selectedRoof.id;
  let fill = 'hsl(14 22% 86%)';
  if (values) {
    try {
      const result = calculateEvent({
        areaM2: roof.mappedAreaM2,
        rainfallMm: values.rainfallMm,
        coefficient: values.coefficient,
        capacityL: values.capacityA,
        initialL: values.initialL,
      });
      fill = result.generatedL > 0 ? shadeForRatio(result.retainedL / result.generatedL) : 'hsl(14 22% 86%)';
    } catch {
      fill = 'hsl(14 22% 86%)';
    }
  }
  return {
    className: 'roof-polygon',
    color: selected ? '#1a1811' : '#9a8f79',
    weight: selected ? 3 : 1,
    fillColor: fill,
    fillOpacity: selected ? 0.9 : 0.62,
  };
}

function updateMapColors() {
  if (!mapReady || !buildingLayer) return;
  const validation = validateScenario(raw);
  const values = validation.ok ? validation.values : null;
  for (const roof of roofs) {
    if (roof.layer) roof.layer.setStyle(mapStyleFor(roof, values));
  }
  const selected = roofs.find((roof) => roof.id === planner.selectedRoof.id);
  if (selected?.layer) selected.layer.bringToFront();
}

function updateMapSelection() {
  if (!mapReady) return;
  updateMapColors();
}

function angledShadeFor(roof, values) {
  if (!values) return '#ddd6c6';
  try {
    const result = calculateEvent({
      areaM2: roof.mappedAreaM2,
      rainfallMm: values.rainfallMm,
      coefficient: values.coefficient,
      capacityL: values.capacityA,
      initialL: values.initialL,
    });
    return result.generatedL > 0 ? shadeForRatio(result.retainedL / result.generatedL) : 'hsl(14 22% 86%)';
  } catch {
    return '#ddd6c6';
  }
}

function updateAngledSelection(validation = null, values = null) {
  const roof = planner.selectedRoof;
  const mapped = roof.id !== 'manual' && roofById.has(roof.id);
  if (!angledMap) return;
  const shades = new Map();
  const shadeValues = validation?.ok ? values : null;
  for (const item of roofs) shades.set(item.id, angledShadeFor(item, shadeValues));
  angledMap.update({
    selectedId: mapped ? roof.id : null,
    savedIds: new Set(planner.saved.map((row) => row.id)),
    dirty: lastDirty,
    shades,
  });
}

function updateMapStatusForView() {
  if (currentMapView === 'angled') {
    if (angledFailed) {
      setMapStatus('Angled view could not start — use the geographic map, roof list or measured area.', 'error');
    } else if (roofs.length === 0) {
      setMapStatus('Pilot footprints are unavailable — use a measured area; the roof list and calculator still work.', 'error');
    } else {
      setMapStatus(`${roofs.length} local footprints · angled view: select a roof or use the list.`, 'ok');
    }
    return;
  }
  if (geoMapError) {
    setMapStatus(`${geoMapError}. The roof list, manual area and calculator still work.`, 'error');
  } else if (tileFailed) {
    setMapStatus('Online basemap unavailable — local footprints, roads and the calculator still work.', 'error');
  } else if (mapReady) {
    setMapStatus(`${roofs.length} local footprints · click a roof or use the list.`, 'ok');
  } else {
    setMapStatus('Geographic map is loading; the roof list and calculator remain available.', 'info');
  }
}

function setMapView(view, { announceView = false } = {}) {
  if (view !== 'angled' && view !== 'geo') return;
  currentMapView = view;
  const shell = $('mapShell');
  shell.dataset.view = view;
  $('angledView').hidden = view !== 'angled';
  $('geoView').hidden = view !== 'geo';
  $('angledViewButton').setAttribute('aria-pressed', view === 'angled' ? 'true' : 'false');
  $('geoViewButton').setAttribute('aria-pressed', view === 'geo' ? 'true' : 'false');
  $('pilotView').hidden = view !== 'geo';
  $('valleyView').hidden = view !== 'geo';
  if (view === 'angled') {
    window.setTimeout(() => angledMap?.resize(), 30);
  } else {
    window.setTimeout(() => map?.invalidateSize(), 40);
  }
  updateMapStatusForView();
  if (announceView) announce(`${view === 'angled' ? 'Angled' : 'Geographic'} map view selected.`, 'info');
}

async function setupAngledMap(dataReady) {
  try {
    await dataReady;
    if (angledMap || angledFailed) return;
    angledMap = createAngledMap({
      svg: $('angledMap'),
      roofs,
      roads: roadsGeoJson,
      onSelect: (roof) => chooseRoof(roof, { announceSelection: true }),
    });
    $('angledFallback').hidden = true;
    $('angledView').classList.remove('is-failed');
    const initialValidation = validateScenario(raw);
    updateAngledSelection(initialValidation, initialValidation.ok ? initialValidation.values : null);
    updateMapStatusForView();
  } catch (error) {
    angledFailed = true;
    $('angledFallback').hidden = false;
    $('angledView').classList.add('is-failed');
    for (const id of ['angledZoomOut', 'angledZoomIn', 'angledReset', 'angledPanToggle']) {
      $(id).disabled = true;
    }
    setMapStatus(`Angled view could not start (${error.message}). Use the geographic map, roof list or measured area.`, 'error');
  }
}

async function loadLeaflet() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/leaflet/leaflet.js', import.meta.url).href;
    script.async = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error('Leaflet did not initialise'));
    };
    script.onerror = () => reject(new Error('Leaflet script failed to load'));
    document.head.append(script);
  });
}

function readRoofs(geojson) {
  if (!geojson || geojson.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) {
    throw new Error('Unexpected footprint file');
  }
  const features = geojson.features.filter(
    (feature) =>
      feature?.geometry?.type === 'Polygon' &&
      Number.isFinite(Number(feature.properties?.area_m2)),
  );
  return features.map((feature) => {
    const osmId = Number(feature.properties?.osm_id);
    return {
      id: feature.id ?? `way/${osmId}`,
      label:
        typeof feature.properties?.label === 'string' && feature.properties.label.trim()
          ? feature.properties.label.trim()
          : `OSM way ${Number.isFinite(osmId) ? osmId : 'unknown'}`,
      mappedAreaM2: Number(feature.properties.area_m2),
      areaSource: 'OSM footprint estimate',
      osmId: Number.isFinite(osmId) ? osmId : null,
      feature,
      layer: null,
    };
  });
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('timed out');
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadData() {
  if (dataLoading) return;
  dataLoading = true;
  beginMapPending();
  let failed = false;
  try {
  const [buildingsResult, roadsResult, manifestResult] = await Promise.allSettled([
    fetchJson(new URL('../data/maitidevi-buildings.geojson', import.meta.url), 12000),
    fetchJson(new URL('../data/maitidevi-roads.geojson', import.meta.url), 4000),
    fetchJson(new URL('../data/manifest.json', import.meta.url), 4000),
  ]);

  if (manifestResult.status === 'fulfilled') {
    const retrieved = manifestResult.value?.retrieved_utc;
    const date = new Date(retrieved);
    if (retrieved && !Number.isNaN(date.valueOf())) {
      dataDateIso = retrieved.slice(0, 10);
      dataDateLabel = dateFormatter.format(date);
    }
    updateDataNote();
  }

  if (buildingsResult.status === 'fulfilled') {
    try {
      roofs = readRoofs(buildingsResult.value);
      buildingsGeoJson = buildingsResult.value;
      roofById = new Map(roofs.map((roof) => [roof.id, roof]));
      featureRoof = new Map(roofs.map((roof) => [roof.feature, roof]));
      $('coverageNote').textContent = `${roofs.length} mapped roofs in this pilot`;
      const way146 = roofs.find((roof) => roof.osmId === 906199099);
      if (way146 && planner.selectedRoof.id === FALLBACK_ROOF.id) {
        planner = { ...planner, selectedRoof: way146, draft: { ...planner.draft, id: way146.id, label: way146.label } };
        if (Number(raw.areaM2) === FALLBACK_ROOF.mappedAreaM2) raw.areaM2 = numText(way146.mappedAreaM2);
        syncInputsFromRaw();
      }
      if (!way146) {
        announce('OSM way 906199099 was not found in this snapshot; the example area remains editable or choose another roof.', 'info');
      }
    } catch (error) {
      failed = true;
      roofs = [];
      buildingsGeoJson = null;
      $('coverageNote').textContent = 'Footprints unavailable — use a measured area';
      setMapStatus(`Footprint file could not be read (${error.message}). Manual area entry still works.`, 'error');
    }
  } else {
    failed = true;
    roofs = [];
    buildingsGeoJson = null;
    $('coverageNote').textContent = 'Footprints unavailable — use a measured area';
    setMapStatus('Pilot footprints could not be loaded. Manual area entry still works.', 'error');
    announce('Pilot footprints could not be loaded. The calculator and manual area entry still work.', 'error');
  }

  if (roadsResult.status === 'fulfilled') {
    roadsGeoJson = roadsResult.value;
  } else {
    roadsGeoJson = null;
  }

  refreshRoofSelect();
  refreshRoofList();
  render();
  } finally {
    endMapPending(failed);
    dataLoading = false;
  }
}

function updateDataNote() {
  $('mapDataDate').textContent = dataDateLabel;
  $('dataNote').textContent = `Data: © OpenStreetMap contributors, ODbL 1.0 · snapshot ${dataDateLabel} · areas are footprint estimates.`;
  $('releaseLine').textContent = releaseInfo
    ? `Release ${releaseInfo.commitShort ?? 'unknown'}${releaseInfo.dirty ? ' (source uncommitted)' : ''} · data ${dataDateLabel}`
    : '';
}

async function initMap(dataReady) {
  if (!window.L) {
    try {
      leaflet = await loadLeaflet();
    } catch (error) {
      geoMapError = error.message;
      updateMapStatusForView();
      return;
    }
  } else {
    leaflet = window.L;
  }
  try {
    await dataReady;
  } catch (error) {
    geoMapError = `Data could not settle (${error.message})`;
    updateMapStatusForView();
    return;
  }
  if (!window.L) return;

  try {
    map = leaflet.map('map', {
      minZoom: 11,
      maxZoom: 19,
      zoomControl: false,
      maxBounds: [
        [27.4, 84.9],
        [28.0, 85.8],
      ],
      maxBoundsViscosity: 0.7,
    }).setView([27.7061, 85.3337], 17);

    leaflet.control.zoom({ position: 'topright' }).addTo(map);

    const tiles = leaflet
      .tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      })
      .addTo(map);
    tiles.on('tileerror', () => {
      if (tileFailed) return;
      tileFailed = true;
      setMapStatus('Online basemap unavailable — local footprints, roads and the calculator still work.', 'error');
    });

    if (roadsGeoJson?.features?.length) {
      leaflet
        .geoJSON(roadsGeoJson, {
          style: { color: '#9a8f79', weight: 2, opacity: 0.7, lineCap: 'round' },
        })
        .addTo(map);
    }

    if (buildingsGeoJson?.features?.length) {
      buildingLayer = leaflet
        .geoJSON(buildingsGeoJson, {
          style: (feature) => {
            const roof = featureRoof.get(feature);
            return roof ? mapStyleFor(roof, validateScenario(raw).ok ? validateScenario(raw).values : null) : {};
          },
          onEachFeature: (feature, layer) => {
            const roof = featureRoof.get(feature);
            if (!roof) return;
            layer.options.className = 'roof-polygon';
            roof.layer = layer;
            layer.bindTooltip(`${roof.label} · ${formatArea(roof.mappedAreaM2)} m²`, {
              className: 'spongektm-tooltip',
              direction: 'top',
            });
            layer.on('click', (event) => {
              if (event.originalEvent) leaflet.DomEvent.stopPropagation(event.originalEvent);
              chooseRoof(roof, { announceSelection: true });
            });
            layer.on('add', () => layer.getElement()?.classList.add('roof-polygon'));
          },
        })
        .addTo(map);
      const bounds = buildingLayer.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18 });
      setMapStatus(`${roofs.length} local footprints · click a roof or use the list.`, 'ok');
    } else {
      map.setView([27.7061, 85.3337], 16);
      setMapStatus('Footprints unavailable — local roads shown; enter an area manually.', 'error');
    }

    map.on('click', (event) => {
      // Leaflet still bubbles a roof click to the map in this setup. Do not
      // let the background handler replace the roof selection with manual entry.
      if (event.originalEvent?.target?.closest?.('.roof-polygon')) return;
      if (planner.selectedRoof.id === 'manual') return;
      enterManualArea('Map point outside the pilot footprints. Enter a measured roof area for this location.');
    });

    mapReady = true;
    updateMapColors();
    if (currentMapView === 'geo') window.setTimeout(() => map?.invalidateSize(), 40);
    updateMapStatusForView();
  } catch (error) {
    geoMapError = `Map could not start (${error.message})`;
    updateMapStatusForView();
  }
}

async function retryRoofData() {
  if (dataLoading) return;
  await loadData();
  if (!roofs.length) return;
  if (angledMap) {
    angledMap.destroy();
    angledMap = null;
  }
  angledFailed = false;
  $('angledFallback').hidden = true;
  $('angledView').classList.remove('is-failed');
  for (const id of ['angledZoomOut', 'angledZoomIn', 'angledReset', 'angledPanToggle']) {
    $(id).disabled = false;
  }
  await setupAngledMap(Promise.resolve());
  if (map) {
    map.remove();
    map = null;
    buildingLayer = null;
    mapReady = false;
    geoMapError = '';
    await initMap(Promise.resolve());
  }
  updateMapStatusForView();
  announce('Mapped roofs reloaded. Your comparison inputs were kept.', 'success');
}

function loadVersion() {
  fetch(new URL('../version.json', import.meta.url), { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((version) => {
      releaseInfo = version;
      updateDataNote();
    })
    .catch(() => {
      $('releaseLine').textContent = 'Local preview — the release build adds a public version manifest.';
    });
}

function exportCsv() {
  if (planner.saved.length === 0) {
    announce('Add at least one roof comparison before exporting.', 'error');
    return;
  }
  const rainfallMm = parseNumber(raw.rainfallMm);
  if (!Number.isFinite(rainfallMm) || rainfallMm < 0) {
    announce('Enter a valid rainfall before exporting so every saved row shares a defined storm.', 'error');
    $('rainfall').focus();
    return;
  }
  try {
    const csv = buildComparisonCsv({
      saved: planner.saved,
      rainfallMm,
      dataDate: dataDateIso,
      generatedAt: new Date().toISOString(),
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = comparisonFilename();
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    announce(`CSV download started: ${planner.saved.length} roof${planner.saved.length === 1 ? '' : 's'} at ${formatMm(rainfallMm)} mm shared rainfall.`, 'success');
  } catch (error) {
    announce(`CSV export failed: ${error.message}`, 'error');
  }
}

function printComparison() {
  if (planner.saved.length === 0) {
    announce('Add at least one roof comparison before printing.', 'error');
    return;
  }
  const rainfallMm = parseNumber(raw.rainfallMm);
  if (!Number.isFinite(rainfallMm) || rainfallMm < 0) {
    announce('Enter a valid rainfall before printing the comparison.', 'error');
    $('rainfall').focus();
    return;
  }
  updatePrintMeta();
  const method = document.querySelector('#method details');
  if (method) method.open = true;
  const data = document.querySelector('#data-notes details');
  if (data) data.open = true;
  announce('Print dialog opened.', 'info');
  window.print();
}

function bindEvents() {
  const form = $('plannerForm');
  form.addEventListener('input', (event) => {
    const rawKey = FIELD_TO_RAW[event.target.id];
    if (!rawKey) return;
    raw[rawKey] = event.target.value;
    render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    saveCurrent();
  });

  $('saveButton').addEventListener('click', saveCurrent);
  $('manualButton').addEventListener('click', newManualRoof);

  $('roofSelect').addEventListener('change', (event) => {
    if (event.target.value === '__manual') {
      enterManualArea();
      return;
    }
    const roof = roofById.get(event.target.value);
    if (roof) chooseRoof(roof, { announceSelection: true });
  });

  $('roofFilter').addEventListener('input', applyRoofFilter);
  const on = (id, event, handler) => {
    const node = $(id);
    if (node) node.addEventListener(event, handler);
  };
  on('exportButton', 'click', exportCsv);
  on('printButton', 'click', printComparison);
  on('newManualButton', 'click', newManualRoof);
  on('manualName', 'input', (event) => {
    const label = event.target.value.trim().slice(0, 80) || 'Measured roof';
    planner = {
      ...planner,
      selectedRoof: { ...planner.selectedRoof, label },
      draft: { ...planner.draft, label },
    };
    $('selectedHeading').textContent = label;
    persistSoon();
  });

  $('angledViewButton').addEventListener('click', () => setMapView('angled', { announceView: true }));
  $('geoViewButton').addEventListener('click', () => setMapView('geo', { announceView: true }));
  $('angledFallbackButton').addEventListener('click', () => setMapView('geo', { announceView: true }));
  $('angledZoomIn').addEventListener('click', () => angledMap?.zoomBy(1.4));
  $('angledZoomOut').addEventListener('click', () => angledMap?.zoomBy(1 / 1.4));
  $('angledReset').addEventListener('click', () => angledMap?.resetCamera());
  $('angledPanToggle').addEventListener('click', () => {
    if (!angledMap) return;
    const pressed = $('angledPanToggle').getAttribute('aria-pressed') !== 'true';
    angledMap.setTouchPan(pressed);
    $('angledPanToggle').setAttribute('aria-pressed', pressed ? 'true' : 'false');
    announce(pressed ? 'Pan map mode on. Swipe to move the angled map.' : 'Pan map mode off. Vertical swipes scroll the page.', 'info');
  });

  $('pilotView').addEventListener('click', () => {
    if (!mapReady) return;
    if (buildingLayer && buildingLayer.getBounds().isValid()) {
      map.fitBounds(buildingLayer.getBounds(), { padding: [24, 24], maxZoom: 18 });
    } else {
      map.setView([27.7061, 85.3337], 16);
    }
  });
  $('valleyView').addEventListener('click', () => {
    if (!mapReady) return;
    map.setView([27.704, 85.324], 12);
  });

  $('mapToggle').addEventListener('click', () => {
    const card = $('mapShell').closest('.map-card');
    const collapsed = card.classList.toggle('is-collapsed');
    const button = $('mapToggle');
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    button.textContent = collapsed ? 'Show map' : 'Hide map';
    if (!collapsed && currentMapView === 'angled') {
      window.setTimeout(() => angledMap?.resize(), 60);
    } else if (!collapsed && map) {
      window.setTimeout(() => map.invalidateSize(), 60);
    }
  });

  $('mapRetry').addEventListener('click', retryRoofData);

  window.addEventListener('beforeprint', () => {
    updatePrintMeta();
    const method = document.querySelector('#method details');
    if (method) method.open = true;
    const data = document.querySelector('#data-notes details');
    if (data) data.open = true;
  });
}

function start() {
  window.addEventListener('pageshow', (event) => {
    // A bfcache snapshot can hold a stale copy of the shared plan; reload from
    // the store so Back/Forward always reflects the latest saved state.
    if (event.persisted) window.location.reload();
  });
  bindEvents();
  refreshRoofSelect();
  refreshRoofList();
  updateDataNote();
  syncInputsFromRaw();
  render();
  const dataReady = loadData();
  setupAngledMap(dataReady);
  initMap(dataReady);
  loadVersion();
}

start();
