// CSV export for saved comparisons. Preserves inputs, results, units, source
// and assumptions. Formula-leading cells are neutralised.

import { rowsWithResults, totalsFor } from './state.js';

const FORMULA_LEADING = /^[=+\-@\t\r]/;

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let text = String(value);
  if (FORMULA_LEADING.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

function line(cells) {
  return cells.map(csvCell).join(',');
}

export function buildComparisonCsv({
  saved,
  rainfallMm,
  dataDate,
  generatedAt,
  roofCount = saved.length,
  source = '© OpenStreetMap contributors',
  license = 'ODbL 1.0',
}) {
  const rows = rowsWithResults(saved, rainfallMm);
  const totals = totalsFor(saved, rainfallMm);
  const out = [];

  out.push(line(['# SpongeKTM roof comparison export']));
  out.push(line(['# Generated at', generatedAt]));
  out.push(line(['# Data date', dataDate]));
  out.push(line(['# Shared rainfall (mm)', rainfallMm]));
  out.push(line(['# Roof comparisons', roofCount]));
  out.push(line(['# Map data source', source]));
  out.push(line(['# Map data license', license]));
  out.push(line(['# Source URL', 'https://www.openstreetmap.org/copyright']));
  out.push(
    line([
      '# Assumption',
      'Effective runoff coefficient covers collection losses, instantaneous available storage, and no usage or infiltration during the event.',
    ]),
  );
  out.push(
    line([
      '# Assumption',
      'Roof overflow is not a street flood depth. Drainage, terrain and surrounding catchments are not modelled. Recharge suitability was not assessed.',
    ]),
  );
  out.push(
    line([
      '# Note',
      'Areas are mapped footprint estimates unless labelled manual. Generic roofs are not identified as schools or owned sites.',
    ]),
  );

  out.push(
    line([
      'Roof ID',
      'Roof label',
      'Area (m2)',
      'Area source',
      'Runoff coefficient',
      'Rainfall (mm)',
      'Tank A capacity (L)',
      'Stored at start (L)',
      'Generated (L)',
      'Retained A (L)',
      'Overflow A (L)',
      'Final tank A (L)',
      'Tank B capacity (L)',
      'Retained B (L)',
      'Overflow B (L)',
      'Final tank B (L)',
    ]),
  );

  for (const row of rows) {
    out.push(
      line([
        row.id,
        row.label,
        Math.round(row.areaM2 * 100) / 100,
        row.areaSource,
        row.coefficient,
        rainfallMm,
        row.capacityA,
        row.initialL,
        roundLitres(row.a.generatedL),
        roundLitres(row.a.retainedL),
        roundLitres(row.a.overflowL),
        roundLitres(row.a.finalTankL),
        row.capacityB,
        roundLitres(row.b.retainedL),
        roundLitres(row.b.overflowL),
        roundLitres(row.b.finalTankL),
      ]),
    );
  }

  out.push(
    line([
      'TOTAL',
      `${totals.count} roof${totals.count === 1 ? '' : 's'}`,
      Math.round(totals.areaM2 * 100) / 100,
      '',
      '',
      rainfallMm,
      totals.capacityA,
      totals.initialL,
      roundLitres(totals.generatedL),
      roundLitres(totals.retainedA),
      roundLitres(totals.overflowA),
      roundLitres(totals.finalTankA),
      totals.capacityB,
      roundLitres(totals.retainedB),
      roundLitres(totals.overflowB),
      roundLitres(totals.finalTankB),
    ]),
  );

  out.push('');
  out.push(line(['# Attribution', source, license, 'https://www.openstreetmap.org/copyright']));

  return `${out.join('\r\n')}\r\n`;
}

function roundLitres(value) {
  return Math.round(value * 100) / 100;
}

export function comparisonFilename(date = new Date()) {
  const iso = date.toISOString().slice(0, 10);
  return `spongektm-comparison-${iso}.csv`;
}
