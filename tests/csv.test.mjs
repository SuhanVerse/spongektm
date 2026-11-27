import test from 'node:test';
import assert from 'node:assert/strict';
import { buildComparisonCsv, comparisonFilename, csvCell } from '../src/csv.js';

const saved = [
  {
    id: 'way/906199099',
    label: 'Roof 146',
    areaM2: 200,
    areaSource: 'OSM footprint estimate',
    coefficient: 0.8,
    capacityA: 3000,
    capacityB: 6000,
    initialL: 0,
  },
  {
    id: 'way/1',
    label: 'Roof 001',
    areaM2: 100,
    areaSource: 'Manual area override',
    coefficient: 0.5,
    capacityA: 1000,
    capacityB: 2000,
    initialL: 500,
  },
];

const build = (rows = saved, extra = {}) =>
  buildComparisonCsv({
    saved: rows,
    rainfallMm: 30,
    dataDate: '2026-11-24',
    generatedAt: '2026-11-24T18:00:00.000Z',
    ...extra,
  });

test('CSV contains metadata, units, inputs, results and totals', () => {
  const csv = build();
  assert.match(csv, /# Data date,2026-11-24/);
  assert.match(csv, /# Shared rainfall \(mm\),30/);
  assert.match(csv, /# Map data source,© OpenStreetMap contributors/);
  assert.match(csv, /# Map data license,ODbL 1\.0/);
  assert.match(csv, /Roof ID,Roof label,Area \(m2\),Area source/);
  assert.match(csv, /Rainfall \(mm\)/);
  assert.match(csv, /Retained A \(L\)/);
  assert.match(csv, /Overflow B \(L\)/);
  assert.match(csv, /way\/906199099,Roof 146,200,OSM footprint estimate,0\.8,30,3000,0,4800,3000,1800,3000,6000,4800,0,4800/);
  assert.match(csv, /TOTAL,2 roofs,300,/, 'totals row includes area');
  assert.match(csv, /TOTAL,2 roofs,300,,,30,4000,500,6300,3500,2800,4000,8000,6300,0,6800/);
  assert.match(csv, /# Assumption/);
  assert.match(csv, /street flood depth/);
});

test('CSV uses CRLF line endings and ends with one newline', () => {
  const csv = build();
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv.includes('\n') && !csv.includes('\r\n'), false);
  assert.equal(csv.split('\r\n').filter(Boolean).length > 10, true);
});

test('CSV quotes commas, quotes and newlines', () => {
  assert.equal(csvCell('Roof "A", west'), '"Roof ""A"", west"');
  assert.equal(csvCell('line one\nline two'), '"line one\nline two"');
  assert.equal(csvCell('Roof 146'), 'Roof 146');
});

test('CSV neutralises formula-leading cells', () => {
  assert.equal(csvCell('=HYPERLINK("http://example.com")'), '"\'=HYPERLINK(""http://example.com"")"');
  assert.equal(csvCell('+SUM(A1)'), "'+SUM(A1)");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('\t=1'), "'\t=1");
});

test('CSV neutralises a formula-like roof label in a downloaded file', () => {
  const csv = build([{ ...saved[0], label: '=2+2' }]);
  assert.match(csv, /way\/906199099,'=2\+2,200/);
});

test('CSV with no saved rows still has a header and zero totals', () => {
  const csv = build([]);
  assert.match(csv, /TOTAL,0 roofs,0/);
});

test('CSV filename is dated', () => {
  assert.equal(
    comparisonFilename(new Date('2026-11-24T12:00:00Z')),
    'spongektm-comparison-2026-11-24.csv',
  );
});
