const SVG_NS = 'http://www.w3.org/2000/svg';
const METERS_PER_DEGREE = 111320;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DRAG_THRESHOLD = 6;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function pointString(point) {
  return `${round(point.x)} ${round(point.y)}`;
}

function polygonPath(points) {
  if (!points.length) return '';
  return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'}${pointString(point)}`).join(' ')} Z`;
}

function outerRing(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return [];
  const points = ring.slice();
  const first = points[0];
  const last = points[points.length - 1];
  if (first?.[0] === last?.[0] && first?.[1] === last?.[1]) points.pop();
  return points.filter((point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
}

/**
 * Project longitude/latitude into a local east/north plane in metres.
 * This is only a drawing projection; mapped area remains the source property.
 */
export function localMeters(lon, lat, originLon, originLat) {
  return {
    x: (lon - originLon) * METERS_PER_DEGREE * Math.cos((originLat * Math.PI) / 180),
    y: (lat - originLat) * METERS_PER_DEGREE,
  };
}

/**
 * Build the pure SVG scene description used by the angle renderer.
 * Roof area is copied from `mappedAreaM2`; it is never calculated from pixels.
 */
export function buildAngleScene(roofs, roads, width, height, options = {}) {
  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);
  const tilt = Number.isFinite(options.tilt) ? options.tilt : 0.62;
  const padding = Number.isFinite(options.padding) ? options.padding : 22;
  const usableWidth = Math.max(20, safeWidth - padding * 2);
  const usableHeight = Math.max(20, safeHeight - padding * 2);

  const sourceRoofs = Array.isArray(roofs) ? roofs : [];
  const buildingRings = sourceRoofs
    .map((roof) => ({ roof, ring: outerRing(roof.feature) }))
    .filter((entry) => entry.ring.length >= 3);

  const allRingPoints = buildingRings.flatMap((entry) => entry.ring);
  const roadPoints = [];
  const roadFeatures = Array.isArray(roads?.features) ? roads.features : [];
  for (const feature of roadFeatures) {
    if (feature?.geometry?.type !== 'LineString' || !Array.isArray(feature.geometry.coordinates)) continue;
    for (const coordinate of feature.geometry.coordinates) {
      if (Array.isArray(coordinate) && Number.isFinite(coordinate[0]) && Number.isFinite(coordinate[1])) {
        roadPoints.push(coordinate);
      }
    }
  }

  const boundsPoints = allRingPoints.length ? allRingPoints : roadPoints;
  if (!boundsPoints.length) {
    return { width: safeWidth, height: safeHeight, tilt, lift: 0, roofs: [], roads: [], bounds: null };
  }

  const lons = boundsPoints.map((point) => point[0]);
  const lats = boundsPoints.map((point) => point[1]);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const originLon = (minLon + maxLon) / 2;
  const originLat = (minLat + maxLat) / 2;

  const localBuildings = buildingRings.map((entry) => ({
    roof: entry.roof,
    ring: entry.ring.map(([lon, lat]) => localMeters(lon, lat, originLon, originLat)),
  }));
  const localRoads = roadFeatures.map((feature) => ({
    feature,
    line: (feature.geometry?.coordinates ?? [])
      .filter((point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
      .map(([lon, lat]) => localMeters(lon, lat, originLon, originLat)),
  }));

  const buildingPoints = localBuildings.flatMap((entry) => entry.ring);
  const roadLocalPoints = localRoads.flatMap((road) => road.line);
  const localPoints = buildingPoints.length ? buildingPoints : roadLocalPoints;
  if (!localPoints.length) {
    return { width: safeWidth, height: safeHeight, tilt, lift: 0, roofs: [], roads: [], bounds: null };
  }

  const xs = localPoints.map((point) => point.x);
  const ys = localPoints.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.max(
    0.0001,
    Math.min(usableWidth / spanX, usableHeight / Math.max(spanY * tilt, 1)),
  );
  const lift = clamp(scale * 1.8, 4, 10);
  const renderedHeight = spanY * scale * tilt + lift;
  const offsetX = (safeWidth - spanX * scale) / 2;
  const offsetY = (safeHeight - renderedHeight) / 2;

  function project(point) {
    return {
      x: offsetX + (point.x - minX) * scale,
      y: offsetY + (maxY - point.y) * scale * tilt + lift,
    };
  }

  const sceneRoofs = localBuildings.map(({ roof, ring }) => {
    const base = ring.map(project);
    const top = base.map((point) => ({ x: point.x, y: point.y - lift }));
    const sideSegments = [];
    for (let index = 0; index < base.length; index += 1) {
      const next = (index + 1) % base.length;
      sideSegments.push(
        `M${pointString(base[index])} L${pointString(base[next])} L${pointString(top[next])} L${pointString(top[index])} Z`,
      );
    }
    const southY = Math.max(...base.map((point) => point.y));
    const centroid = base.reduce(
      (accumulator, point) => ({ x: accumulator.x + point.x, y: accumulator.y + point.y }),
      { x: 0, y: 0 },
    );
    return {
      id: roof.id,
      label: roof.label,
      areaM2: roof.mappedAreaM2,
      base,
      top,
      basePath: polygonPath(base),
      topPath: polygonPath(top),
      sidePath: sideSegments.join(' '),
      southY,
      centroid: { x: centroid.x / base.length, y: centroid.y / base.length },
    };
  });

  const sceneRoads = localRoads
    .filter((road) => road.line.length >= 2)
    .map((road) => {
      const points = road.line.map(project);
      return {
        id: road.feature.id ?? null,
        path: points.map((point, index) => `${index === 0 ? 'M' : 'L'}${pointString(point)}`).join(' '),
      };
    });

  sceneRoofs.sort((a, b) => a.southY - b.southY);

  return {
    width: safeWidth,
    height: safeHeight,
    tilt,
    lift,
    scale,
    origin: { lon: originLon, lat: originLat },
    bounds: { minX, maxX, minY, maxY },
    roofs: sceneRoofs,
    roads: sceneRoads,
    ground: { x: offsetX, y: offsetY, width: spanX * scale, height: renderedHeight },
  };
}

function makeSvgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined) element.setAttribute(key, String(value));
  }
  return element;
}

/**
 * Interactive SVG renderer. The application passes roof objects and receives
 * the selected roof through onSelect; it owns all calculation state.
 */
export class AngledMap {
  constructor({ svg, roofs, roads, onSelect }) {
    if (!svg) throw new Error('Angled map SVG is missing');
    this.svg = svg;
    this.roofs = Array.isArray(roofs) ? roofs : [];
    this.roads = roads;
    this.onSelect = typeof onSelect === 'function' ? onSelect : null;
    this.roofById = new Map(this.roofs.map((roof) => [roof.id, roof]));
    this.width = 0;
    this.height = 0;
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.scene = null;
    this.camera = null;
    this.roofsGroup = null;
    this.roofElements = new Map();
    this.state = { selectedId: null, savedIds: new Set(), dirty: false, shades: null };
    this.lastSelectedId = null;
    this.pointers = new Map();
    this.drag = null;
    this.pinch = null;
    this.moved = false;
    this.suppressClick = false;
    this.pressRoofId = null;
    this.touchPan = false;
    this.resizeObserver = null;
    this.resizeTimer = 0;

    this.onPointerDown = (event) => this.handlePointerDown(event);
    this.onPointerMove = (event) => this.handlePointerMove(event);
    this.onPointerUp = (event) => this.handlePointerUp(event);
    this.onPointerCancel = (event) => this.handlePointerCancel(event);
    this.onClick = (event) => this.handleClick(event);
    this.svg.addEventListener('pointerdown', this.onPointerDown);
    this.svg.addEventListener('pointermove', this.onPointerMove);
    this.svg.addEventListener('pointerup', this.onPointerUp);
    this.svg.addEventListener('pointercancel', this.onPointerCancel);
    this.svg.addEventListener('lostpointercapture', this.onPointerCancel);
    this.svg.addEventListener('click', this.onClick);

    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.width !== Math.round(this.svg.clientWidth) || this.height !== Math.round(this.svg.clientHeight)) {
          this.resize();
        }
      });
      this.resizeObserver.observe(this.svg);
    }
    this.resize();
    if (!this.scene) window.requestAnimationFrame(() => this.resize());
  }

  getSize() {
    return {
      width: Math.max(1, Math.round(this.svg.clientWidth || this.svg.parentElement?.clientWidth || 0)),
      height: Math.max(1, Math.round(this.svg.clientHeight || this.svg.parentElement?.clientHeight || 0)),
    };
  }

  destroy() {
    this.resizeObserver?.disconnect();
    window.clearTimeout(this.resizeTimer);
    this.svg.removeEventListener('pointerdown', this.onPointerDown);
    this.svg.removeEventListener('pointermove', this.onPointerMove);
    this.svg.removeEventListener('pointerup', this.onPointerUp);
    this.svg.removeEventListener('pointercancel', this.onPointerCancel);
    this.svg.removeEventListener('lostpointercapture', this.onPointerCancel);
    this.svg.removeEventListener('click', this.onClick);
    this.pointers.clear();
    this.roofElements.clear();
    this.svg.replaceChildren();
  }

  resize() {
    const { width, height } = this.getSize();
    if (width <= 1 || height <= 1) return false;
    if (this.scene && width === this.width && height === this.height) return true;
    this.width = width;
    this.height = height;
    this.renderScene();
    return true;
  }

  renderScene() {
    const width = Math.max(1, this.width);
    const height = Math.max(1, this.height);
    const scene = buildAngleScene(this.roofs, this.roads, width, height);
    this.scene = scene;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const defs = makeSvgElement('defs');
    const pattern = makeSvgElement('pattern', {
      id: 'angled-ground-grid',
      width: 32,
      height: 32,
      patternUnits: 'userSpaceOnUse',
    });
    pattern.append(
      makeSvgElement('path', {
        d: 'M 32 0 L 0 0 0 32',
        fill: 'none',
        stroke: '#d5d0c2',
        'stroke-width': '0.55',
      }),
    );
    defs.append(pattern);
    const ground = makeSvgElement('rect', {
      class: 'angled-ground',
      x: 0,
      y: 0,
      width,
      height,
      fill: 'url(#angled-ground-grid)',
    });
    const camera = makeSvgElement('g', { class: 'angled-camera' });
    const roadsGroup = makeSvgElement('g', { class: 'angled-roads', 'aria-hidden': 'true' });
    for (const road of scene.roads) {
      roadsGroup.append(makeSvgElement('path', { class: 'angled-road', d: road.path }));
    }
    // The searchable roof list is the keyboard and screen-reader alternative;
    // keeping 226 graphic names in the accessibility tree would be noise.
    const roofsGroup = makeSvgElement('g', { class: 'angled-roofs', 'aria-hidden': 'true' });
    this.roofElements = new Map();
    for (const roof of scene.roofs) {
      const group = makeSvgElement('g', { class: 'angled-building' });
      group.dataset.roofId = roof.id;
      const side = makeSvgElement('path', { class: 'angled-side', d: roof.sidePath, 'aria-hidden': 'true' });
      const top = makeSvgElement('path', {
        class: 'angled-roof',
        d: roof.topPath,
        'data-roof-id': roof.id,
        'aria-label': `${roof.label}, ${roof.areaM2} square metre mapped footprint. Select roof.`,
      });
      const title = makeSvgElement('title');
      title.textContent = `${roof.label} · ${roof.areaM2} m² · illustrative height`;
      const hitTitle = makeSvgElement('title');
      hitTitle.textContent = `${roof.label} · ${roof.areaM2} m²`;
      top.append(hitTitle);
      group.append(side, top, title);
      roofsGroup.append(group);
      this.roofElements.set(roof.id, { roof, group, top });
    }
    camera.append(roadsGroup, roofsGroup);
    this.svg.replaceChildren(defs, ground, camera);
    this.camera = camera;
    this.roofsGroup = roofsGroup;
    this.lastSelectedId = null;
    this.applyCamera();
    this.update(this.state);
  }

  applyCamera() {
    if (!this.camera) return;
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    this.camera.setAttribute(
      'transform',
      `translate(${round(this.panX)} ${round(this.panY)}) translate(${round(centerX)} ${round(centerY)}) scale(${round(this.zoom)}) translate(${round(-centerX)} ${round(-centerY)})`,
    );
  }

  clampCamera() {
    this.zoom = clamp(this.zoom, MIN_ZOOM, MAX_ZOOM);
    // Allow a modest pan at the fitted scale; the canvas is a diagram, not a
    // bounded street map, and the user needs room to inspect edge roofs.
    const maxPanX = Math.max(24, this.width * 0.1) + (this.width * (this.zoom - 1)) / 2;
    const maxPanY = Math.max(24, this.height * 0.1) + (this.height * (this.zoom - 1)) / 2;
    this.panX = clamp(this.panX, -maxPanX, maxPanX);
    this.panY = clamp(this.panY, -maxPanY, maxPanY);
  }

  setZoom(nextZoom) {
    const previous = this.zoom;
    this.zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    const ratio = this.zoom / previous;
    this.panX *= ratio;
    this.panY *= ratio;
    this.clampCamera();
    this.applyCamera();
  }

  zoomBy(factor) {
    this.setZoom(this.zoom * factor);
  }

  resetCamera() {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyCamera();
  }

  panBy(dx, dy) {
    this.panX += dx;
    this.panY += dy;
    this.clampCamera();
    this.applyCamera();
  }

  setTouchPan(enabled) {
    this.touchPan = Boolean(enabled);
    this.svg.classList.toggle('is-pan-mode', this.touchPan);
  }

  update(state = {}) {
    if (state.selectedId !== undefined) this.state.selectedId = state.selectedId;
    if (state.savedIds !== undefined) this.state.savedIds = state.savedIds instanceof Set ? state.savedIds : new Set(state.savedIds);
    if (state.dirty !== undefined) this.state.dirty = Boolean(state.dirty);
    if (state.shades !== undefined) this.state.shades = state.shades;

    const selectedId = this.state.selectedId;
    for (const [id, { group, top }] of this.roofElements) {
      group.classList.toggle('is-selected', id === selectedId);
      group.classList.toggle('is-saved', this.state.savedIds.has(id));
      group.classList.toggle('is-dirty', id === selectedId && this.state.dirty);
      const shade = this.state.shades?.get?.(id);
      if (shade) top.style.setProperty('--angled-fill', shade);
      else top.style.removeProperty('--angled-fill');
    }

    if (this.roofsGroup && selectedId !== this.lastSelectedId) {
      for (const roof of this.scene?.roofs ?? []) {
        if (roof.id === selectedId) continue;
        const entry = this.roofElements.get(roof.id);
        if (entry) this.roofsGroup.append(entry.group);
      }
      const selected = this.roofElements.get(selectedId);
      if (selected) this.roofsGroup.append(selected.group);
      this.lastSelectedId = selectedId;
    }

    const selected = this.roofElements.get(selectedId)?.roof;
    this.svg.setAttribute(
      'aria-label',
      selected
        ? `Angled illustrative view of Maitidevi roofs. Selected ${selected.label}, ${selected.areaM2} square metres.`
        : 'Angled illustrative view of Maitidevi roofs. Use the roof list to select a roof.',
    );
  }

  handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Pointer capture retargets the later click to the SVG root in Chromium,
    // so remember the roof under the original press for click selection.
    this.pressRoofId = event.target.closest?.('.angled-roof[data-roof-id]')?.dataset.roofId ?? null;
    if (!this.svg.hasPointerCapture?.(event.pointerId)) {
      try {
        this.svg.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is an enhancement; the map still works without it.
      }
    }
    this.suppressClick = false;
    this.moved = false;
    this.pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      pointerType: event.pointerType,
    });
    if (this.pointers.size === 1) {
      this.drag = {
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        pointerType: event.pointerType,
      };
      this.pinch = null;
    } else if (this.pointers.size >= 2) {
      const [first, second] = [...this.pointers.values()];
      this.pinch = {
        distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
        zoom: this.zoom,
        midpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      };
      this.moved = true;
    }
  }

  handlePointerMove(event) {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (this.pointers.size >= 2) {
      const [first, second] = [...this.pointers.values()];
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      if (this.pinch) {
        this.setZoom(this.pinch.zoom * (distance / this.pinch.distance));
        const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
        this.panBy(midpoint.x - this.pinch.midpoint.x, midpoint.y - this.pinch.midpoint.y);
        this.pinch.midpoint = midpoint;
      }
      this.moved = true;
      return;
    }

    if (!this.drag) return;
    const totalX = pointer.x - this.drag.startX;
    const totalY = pointer.y - this.drag.startY;
    const distance = Math.hypot(totalX, totalY);
    if (distance < DRAG_THRESHOLD && !this.moved) return;

    const canPan = this.drag.pointerType !== 'touch' || this.touchPan || Math.abs(totalX) > Math.abs(totalY);
    if (!canPan) return;
    const dx = pointer.x - this.drag.x;
    const dy = pointer.y - this.drag.y;
    this.drag.x = pointer.x;
    this.drag.y = pointer.y;
    this.moved = true;
    this.panBy(dx, dy);
  }

  handlePointerUp(event) {
    this.pointers.delete(event.pointerId);
    if (this.svg.hasPointerCapture?.(event.pointerId)) {
      try {
        this.svg.releasePointerCapture(event.pointerId);
      } catch {
        // The browser may have released it already.
      }
    }
    if (this.pointers.size === 1) {
      const remaining = [...this.pointers.values()][0];
      this.drag = {
        x: remaining.x,
        y: remaining.y,
        startX: remaining.x,
        startY: remaining.y,
        pointerType: remaining.pointerType,
      };
      this.pinch = null;
    } else if (this.pointers.size === 0) {
      this.suppressClick = this.moved;
      this.drag = null;
      this.pinch = null;
      this.moved = false;
    }
  }

  handlePointerCancel(event) {
    this.pointers.delete(event.pointerId);
    this.drag = null;
    this.pinch = null;
    this.moved = false;
    this.pressRoofId = null;
  }

  handleClick(event) {
    if (this.suppressClick) {
      this.suppressClick = false;
      this.pressRoofId = null;
      return;
    }
    const target = event.target.closest?.('.angled-roof[data-roof-id]');
    const roofId = target?.dataset.roofId ?? this.pressRoofId;
    this.pressRoofId = null;
    if (!roofId) return;
    const roof = this.roofById.get(roofId);
    if (roof) this.onSelect?.(roof);
  }
}

export function createAngledMap(options) {
  return new AngledMap(options);
}

export { DRAG_THRESHOLD, MIN_ZOOM, MAX_ZOOM };
