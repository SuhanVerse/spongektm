import { parseNumber } from './calc.js';
import { buildComparisonCsv, comparisonFilename } from './csv.js';
import { removeSaved, rowsWithResults, savedRowToRoof, totalsFor } from './state.js';
import {
  clearPlan,
  isPersistenceEnabled,
  loadPlan,
  parsePlanJson,
  planJson,
  savePlan,
  setPersistence,
} from './store.js';

const $ = (id) => document.getElementById(id);
const litres = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const areas = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const depths = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

const DEFAULT_ROOF = {
  id: 'way/906199099',
  label: 'Roof 146',
  areaM2: 211.99,
  areaSource: 'OSM footprint estimate',
  osmId: 906199099,
};

const DEFAULT_RAW = {
  rainfallMm: '30',
  areaM2: '211.99',
  coefficient: '0.8',
  capacityA: '3000',
  capacityB: '6000',
  initialL: '0',
};

function defaultPlan() {
  return {
    v: 1,
    rainfallMm: 30,
    selected: { ...DEFAULT_ROOF },
    draft: {
      id: DEFAULT_ROOF.id,
      label: DEFAULT_ROOF.label,
      areaM2: DEFAULT_ROOF.areaM2,
      coefficient: 0.8,
      capacityA: 3000,
      capacityB: 6000,
      initialL: 0,
    },
    saved: [],
    raw: { ...DEFAULT_RAW },
    persistent: isPersistenceEnabled(),
  };
}

let plan = loadPlan() ?? defaultPlan();
let dataDate = '2026-11-24';
let dataDateLabel = '24 Nov 2026';

function announce(message, kind = 'info') {
  const status = $('plansStatus');
  status.textContent = message;
  status.dataset.kind = kind;
}

function updateNav() {
  const count = $('navSavedCount');
  count.hidden = plan.saved.length === 0;
  count.textContent = String(plan.saved.length);
}

function formatLitres(value) {
  return litres.format(value);
}

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function download(name, contents, type) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function updatePrintMeta() {
  const generated = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  $('plansPrintMeta').textContent = `Shared storm rainfall: ${depths.format(plan.rainfallMm)} mm · Data: ${dataDateLabel} · ${plan.saved.length} roof${plan.saved.length === 1 ? '' : 's'} · © OpenStreetMap contributors (ODbL 1.0) · Generated ${generated}`;
}

function render() {
  const saved = plan.saved;
  const rainfall = plan.rainfallMm;
  const body = $('plansBody');
  const foot = $('plansFoot');
  const table = $('plansTable');
  body.replaceChildren();
  foot.replaceChildren();

  $('plansCaption').textContent = saved.length
    ? `${saved.length} of 6 roofs · one shared ${depths.format(rainfall)} mm storm · changes recalculate every row.`
    : 'No roofs saved yet. Add one in the planner and it will appear here.';
  $('plansRainfall').value = String(rainfall);
  table.hidden = saved.length === 0;
  $('plansEmpty').hidden = saved.length > 0;
  $('plansExportCsv').disabled = saved.length === 0;
  $('plansPrint').disabled = saved.length === 0;

  if (saved.length === 0) {
    $('plansTotals').textContent = 'Totals add one independent tank per roof; no roof is counted twice.';
    $('plansPrintMeta').textContent = '';
    updateNav();
    return;
  }

  const rows = rowsWithResults(saved, rainfall);
  const totals = totalsFor(saved, rainfall);

  for (const row of rows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    const name = document.createElement('span');
    name.className = 'roof-name';
    name.textContent = row.label;
    const meta = document.createElement('span');
    meta.className = 'roof-meta';
    meta.textContent = `${areas.format(row.areaM2)} m² · ${row.areaSource}`;
    th.append(name, meta);
    tr.append(th);
    tr.append(cell(String(row.coefficient)));
    tr.append(cell(formatLitres(row.initialL)));
    tr.append(cell(`${formatLitres(row.capacityA)} / ${formatLitres(row.capacityB)}`));
    tr.append(cell(formatLitres(row.a.generatedL)));
    tr.append(cell(`${formatLitres(row.a.retainedL)} / ${formatLitres(row.b.retainedL)}`));
    tr.append(cell(`${formatLitres(row.a.overflowL)} / ${formatLitres(row.b.overflowL)}`));

    const actions = document.createElement('td');
    actions.className = 'row-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'button button-secondary button-small';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', `Edit ${row.label} in the planner`);
    edit.addEventListener('click', () => editRow(row));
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

  const tr = document.createElement('tr');
  const label = document.createElement('th');
  label.scope = 'row';
  label.textContent = `Totals (${totals.count} roof${totals.count === 1 ? '' : 's'})`;
  tr.append(label, cell(''), cell(formatLitres(totals.initialL)), cell(`${formatLitres(totals.capacityA)} / ${formatLitres(totals.capacityB)}`), cell(formatLitres(totals.generatedL)), cell(`${formatLitres(totals.retainedA)} / ${formatLitres(totals.retainedB)}`), cell(`${formatLitres(totals.overflowA)} / ${formatLitres(totals.overflowB)}`), cell(''));
  foot.append(tr);
  $('plansTotals').textContent = `Totals add one independent tank per roof; no roof is counted twice. Scenario A total capacity ${formatLitres(totals.capacityA)} L; Scenario B ${formatLitres(totals.capacityB)} L.`;
  updatePrintMeta();
  updateNav();
}

function saveCurrentPlan() {
  const result = savePlan(plan);
  if (!result.ok) announce(result.reason, 'error');
  return result.ok;
}

function editRow(row) {
  plan.selected = {
    id: row.id,
    label: row.label,
    areaM2: row.areaM2,
    areaSource: row.areaSource,
    osmId: row.osmId ?? null,
  };
  plan.draft = {
    id: row.id,
    label: row.label,
    areaM2: row.areaM2,
    coefficient: row.coefficient,
    capacityA: row.capacityA,
    capacityB: row.capacityB,
    initialL: row.initialL,
  };
  plan.raw = {
    rainfallMm: String(plan.rainfallMm),
    areaM2: String(row.areaM2),
    coefficient: String(row.coefficient),
    capacityA: String(row.capacityA),
    capacityB: String(row.capacityB),
    initialL: String(row.initialL),
  };
  if (!saveCurrentPlan()) return;
  location.href = '../planner/';
}

function removeRow(row) {
  plan = removeSaved(plan, row.id);
  saveCurrentPlan();
  render();
  announce(`${row.label} removed from the shared plan.`, 'info');
}

function exportCsv() {
  try {
    const csv = buildComparisonCsv({
      saved: plan.saved,
      rainfallMm: plan.rainfallMm,
      dataDate,
      generatedAt: new Date().toISOString(),
    });
    download(comparisonFilename(), csv, 'text/csv;charset=utf-8');
    announce(`CSV download started for ${plan.saved.length} roof${plan.saved.length === 1 ? '' : 's'}.`, 'success');
  } catch (error) {
    announce(`CSV export failed: ${error.message}`, 'error');
  }
}

function exportPlan() {
  try {
    download(`spongektm-plan-${new Date().toISOString().slice(0, 10)}.json`, planJson(plan), 'application/json');
    announce('Plan file download started. It restores on this or another browser.', 'success');
  } catch (error) {
    announce(error.message, 'error');
  }
}

async function importPlan(file) {
  if (!file) return;
  try {
    const imported = parsePlanJson(await file.text());
    imported.persistent = isPersistenceEnabled();
    plan = imported;
    if (!saveCurrentPlan()) return;
    render();
    announce('Plan imported. It replaces the plan currently open in this tab.', 'success');
  } catch (error) {
    announce(error.message, 'error');
  } finally {
    $('plansImportInput').value = '';
  }
}

function clearAll() {
  if (!window.confirm('Clear the saved plan in this browser? Export a plan file first if you need a copy.')) return;
  if (!clearPlan()) {
    announce('This browser blocked clearing its storage.', 'error');
    return;
  }
  plan = defaultPlan();
  $('plansPersist').checked = isPersistenceEnabled();
  render();
  announce('Saved plan cleared. On-device saving is off; only SpongeKTM’s own browser data was removed.', 'info');
}

function bind() {
  $('plansRainfall').addEventListener('change', (event) => {
    const value = parseNumber(event.target.value);
    const error = $('plansRainfallError');
    if (!Number.isFinite(value) || value < 0) {
      error.hidden = false;
      error.textContent = 'Enter a rainfall depth of 0 or more millimetres.';
      event.target.value = String(plan.rainfallMm);
      return;
    }
    error.hidden = true;
    plan.rainfallMm = value;
    plan.raw.rainfallMm = String(value);
    saveCurrentPlan();
    render();
  });

  $('plansExportCsv').addEventListener('click', exportCsv);
  $('plansPrint').addEventListener('click', () => {
    if (plan.saved.length === 0) return;
    updatePrintMeta();
    announce('Print dialog opened.', 'info');
    window.print();
  });
  $('plansExportJson').addEventListener('click', exportPlan);
  $('plansImportInput').addEventListener('change', (event) => importPlan(event.target.files?.[0]));
  $('plansClear').addEventListener('click', clearAll);
  $('plansPersist').addEventListener('change', (event) => {
    const result = setPersistence(event.target.checked, plan);
    if (!result.ok) {
      event.target.checked = false;
      announce(result.reason, 'error');
      return;
    }
    plan.persistent = event.target.checked;
    announce(event.target.checked ? 'On-device saving enabled for this plan.' : 'On-device saving disabled; the tab keeps the plan.', 'info');
  });
}

async function loadDataDate() {
  try {
    const response = await fetch(new URL('../data/manifest.json', import.meta.url));
    if (!response.ok) return;
    const manifest = await response.json();
    const date = new Date(manifest.retrieved_utc);
    if (!Number.isNaN(date.valueOf())) {
      dataDate = manifest.retrieved_utc.slice(0, 10);
      dataDateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
      $('plansDataNote').textContent = `Data: © OpenStreetMap contributors, ODbL 1.0 · snapshot ${dataDateLabel} · areas are footprint estimates.`;
      updatePrintMeta();
    }
  } catch {
    // Keep the documented snapshot date.
  }
}

$('plansPersist').checked = isPersistenceEnabled();
bind();
render();
loadDataDate();
