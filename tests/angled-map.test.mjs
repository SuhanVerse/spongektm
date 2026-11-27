import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildAngleScene, localMeters } from '../src/angled-map.js';

const buildings = JSON.parse(
  fs.readFileSync(new URL('../data/maitidevi-buildings.geojson', import.meta.url), 'utf8'),
);
const roads = JSON.parse(
  fs.readFileSync(new URL('../data/maitidevi-roads.geojson', import.meta.url), 'utf8'),
);

const roofs = buildings.features.map((feature) => ({
  id: feature.id,
  label: feature.properties.label,
  mappedAreaM2: Number(feature.properties.area_m2),
  feature,
}));

test('local projection is stable and preserves source coordinates', () => {
  const origin = [85.3337, 27.7061];
  const here = localMeters(origin[0], origin[1], origin[0], origin[1]);
  const east = localMeters(origin[0] + 0.001, origin[1], origin[0], origin[1]);
  const north = localMeters(origin[0], origin[1] + 0.001, origin[0], origin[1]);
  assert.deepEqual(here, { x: 0, y: 0 });
  assert.ok(east.x > 0);
  assert.ok(north.y > 0);
  assert.equal(east.y, 0);
});

test('angle scene preserves all stable roof IDs and mapped areas', () => {
  const scene = buildAngleScene(roofs, roads, 820, 380);
  assert.equal(scene.roofs.length, 226);
  assert.equal(new Set(scene.roofs.map((roof) => roof.id)).size, 226);
  const selected = scene.roofs.find((roof) => roof.id === 'way/906199099');
  assert.equal(selected.areaM2, 211.99);
  assert.equal(selected.label, 'Roof 146');
  assert.ok(selected.topPath.length > 0);
  assert.ok(selected.sidePath.length > 0);
  assert.ok(selected.top.every((point, index) => point.y < selected.base[index].y));
  assert.equal(scene.roads.length, 14);
});

test('angle scene refits without changing real roof areas or IDs', () => {
  const desktop = buildAngleScene(roofs, roads, 820, 380);
  const phone = buildAngleScene(roofs, roads, 320, 300);
  const desktopById = new Map(desktop.roofs.map((roof) => [roof.id, roof]));
  for (const roof of phone.roofs) {
    const original = desktopById.get(roof.id);
    assert.ok(original);
    assert.equal(roof.areaM2, original.areaM2);
  }
  assert.equal(phone.roofs.length, desktop.roofs.length);
  assert.ok(phone.scale < desktop.scale);
});

test('projected roofs remain in the drawing bounds and are depth ordered', () => {
  const scene = buildAngleScene(roofs, roads, 390, 300);
  for (const roof of scene.roofs) {
    for (const point of [...roof.base, ...roof.top]) {
      assert.ok(point.x >= -0.01 && point.x <= 390.01);
      assert.ok(point.y >= -0.01 && point.y <= 300.01);
    }
  }
  for (let index = 1; index < scene.roofs.length; index += 1) {
    assert.ok(scene.roofs[index - 1].southY <= scene.roofs[index].southY);
  }
});

test('empty geometry produces an empty scene without throwing', () => {
  const scene = buildAngleScene([], { type: 'FeatureCollection', features: [] }, 390, 300);
  assert.equal(scene.roofs.length, 0);
  assert.equal(scene.roads.length, 0);
  assert.equal(scene.bounds, null);
});

test('roads still draw when footprints are unavailable', () => {
  const scene = buildAngleScene([], roads, 390, 300);
  assert.equal(scene.roofs.length, 0);
  assert.equal(scene.roads.length, 14);
  assert.ok(scene.roads.every((road) => road.path.length > 0));
  assert.notEqual(scene.bounds, null);
});
