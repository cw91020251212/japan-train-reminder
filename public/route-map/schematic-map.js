import { distanceMeters } from './map-data.js';

/**
 * A lightweight schematic railway map. It deliberately does not use a tile
 * background: the white canvas, coloured lines and station bubbles follow the
 * familiar Japanese route-map convention while every position still comes from
 * the MLIT N02 coordinates in this project's own data.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const REGIONS = [
  { id: 'HOK', label: '北海道', minLat: 41.2, maxLat: 45.7, minLng: 139.2, maxLng: 146.0 },
  { id: 'TOH', label: '東北', minLat: 36.6, maxLat: 41.7, minLng: 139.3, maxLng: 142.2 },
  { id: 'KNT', label: '關東', minLat: 34.6, maxLat: 37.15, minLng: 138.25, maxLng: 141.05 },
  { id: 'CHT', label: '中部', minLat: 34.3, maxLat: 37.6, minLng: 135.7, maxLng: 139.2 },
  { id: 'JSH', label: '北陸', minLat: 35.8, maxLat: 37.7, minLng: 135.7, maxLng: 137.8 },
  { id: 'KNK', label: '關西', minLat: 33.2, maxLat: 35.9, minLng: 133.9, maxLng: 136.7 },
  { id: 'CUG', label: '中國', minLat: 33.8, maxLat: 35.8, minLng: 130.7, maxLng: 134.7 },
  { id: 'SHK', label: '四國', minLat: 32.5, maxLat: 34.7, minLng: 131.9, maxLng: 134.9 },
  { id: 'KYU', label: '九州・沖繩', minLat: 23.8, maxLat: 34.2, minLng: 122.7, maxLng: 132.3 },
];

const PALETTE = [
  '#e60012', '#f39800', '#f6aa00', '#8fc31f', '#00a650', '#00a0e9',
  '#0068b7', '#1d2088', '#920783', '#e4007f', '#9b7cb6', '#00ada9',
  '#d7c447', '#bb641d', '#6cbb5a', '#b6007a', '#e85298', '#0079c2',
  '#c9242f', '#ff7e00', '#00b2e5', '#00ac9a', '#9acd32', '#f15a22',
];

const LINE_COLORS = [
  [/山手/, '#9acd32'], [/中央/, '#f15a22'], [/総武/, '#ffd400'], [/京浜東北/, '#00b2e5'],
  [/埼京/, '#00ac9a'], [/常磐/, '#00b261'], [/横須賀/, '#0067c0'], [/湘南新宿/, '#e60012'],
  [/東海道/, '#f68b1e'], [/京葉/, '#c9242f'], [/武蔵野/, '#ff7e00'], [/南武/, '#ffd900'],
  [/京王/, '#dd0077'], [/小田急/, '#0067c0'], [/東急/, '#e60012'], [/京急/, '#e60012'],
  [/西武/, '#00a0e9'], [/東武/, '#0067c0'], [/銀座/, '#f39700'], [/丸ノ内/, '#e60012'],
  [/日比谷/, '#9caeb7'], [/東西/, '#00a7db'], [/千代田/, '#00a650'], [/有楽町/, '#d7c447'],
  [/半蔵門/, '#9b7cb6'], [/南北/, '#00ada9'], [/副都心/, '#bb641d'], [/浅草/, '#e85298'],
  [/三田/, '#0079c2'], [/新宿/, '#6cbb5a'], [/大江戸/, '#b6007a'], [/みなとみらい/, '#00a7db'],
  [/ゆりかもめ/, '#00a7db'], [/つくば/, '#00a7db'], [/多摩都市/, '#e85298'], [/日暮里/, '#d7c447'],
];

const MAJOR_NAMES = new Set([
  '東京', '新宿', '渋谷', '池袋', '上野', '品川', '横浜', '大宮', '千葉', '八王子', '立川',
  '川崎', '吉祥寺', '秋葉原', '銀座', '大手町', '新橋', '有楽町', '浜松町', '目黒', '恵比寿',
  '日本橋', '押上', '北千住', '松戸', '船橋', '西船橋', '浦和', '川越', '所沢', '町田',
  '相模大野', '藤沢', '鎌倉', '小田原', '熱海', '水戸', '土浦', '宇都宮', '高崎', '前橋',
  '熊谷', '成田', '佐倉', '幕張', '蘇我', '大船', '平塚', '茅ヶ崎', '新宿三丁目', '中野',
  '三鷹', '国分寺', '西国分寺', '武蔵小杉', '自由が丘', '二子玉川', '表参道', '六本木',
  '札幌', '函館', '旭川', '帯広', '釧路', '北見', '青森', '盛岡', '仙台', '秋田', '山形',
  '福島', '郡山', 'いわき', '新潟', '長野', '金沢', '富山', '福井', '名古屋', '静岡', '浜松',
  '岐阜', '津', '大津', '京都', '大阪', '神戸', '奈良', '和歌山', '岡山', '広島', '山口',
  '下関', '松山', '高松', '徳島', '高知', '福岡', '北九州', '熊本', '鹿児島', '長崎', '大分',
  '宮崎', '那覇',
]);

function colorFor(company, line) {
  const name = String(line || '');
  for (const [pattern, color] of LINE_COLORS) if (pattern.test(name)) return color;
  const key = `${company || ''}|${name}`;
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function project(lat, lng) {
  return [lng * Math.PI / 180, -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
}

export function inverseProject(x, y) {
  return [(2 * Math.atan(Math.exp(-y)) - Math.PI / 2) * 180 / Math.PI, x * 180 / Math.PI];
}

const WARP_CENTER = project(35.681236, 139.767125);
const WARP_RADIUS = 0.011;
const WARP_STRENGTH = 0.95;

// A gentle radial spread around Tokyo: the dense centre gets room for station
// names while outer Kanto keeps its familiar geography.
export function warp(x, y) {
  const dx = x - WARP_CENTER[0];
  const dy = y - WARP_CENTER[1];
  const radius = Math.hypot(dx, dy);
  const factor = 1 + WARP_STRENGTH * Math.exp(-radius / WARP_RADIUS);
  return [WARP_CENTER[0] + dx * factor, WARP_CENTER[1] + dy * factor];
}

export function unwarp(x, y) {
  const dx = x - WARP_CENTER[0];
  const dy = y - WARP_CENTER[1];
  const radius = Math.hypot(dx, dy);
  if (radius < 1e-9) return [x, y];
  let low = 0;
  let high = radius;
  for (let index = 0; index < 32; index += 1) {
    const middle = (low + high) / 2;
    const mapped = middle * (1 + WARP_STRENGTH * Math.exp(-middle / WARP_RADIUS));
    if (mapped < radius) low = middle; else high = middle;
  }
  const original = (low + high) / 2;
  const ratio = original / radius;
  return [WARP_CENTER[0] + dx * ratio, WARP_CENTER[1] + dy * ratio];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function svgEl(name, attrs = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

export function pointInRegion(point, region) {
  return point.lat >= region.minLat && point.lat <= region.maxLat
    && point.lng >= region.minLng && point.lng <= region.maxLng;
}

function simplify(points, tolerance) {
  if (points.length <= 2 || !(tolerance > 0)) return points;
  const sq = tolerance * tolerance;
  const first = points[0];
  const last = points[points.length - 1];
  let index = -1;
  let max = sq;
  for (let i = 1; i < points.length - 1; i += 1) {
    const dx = last[0] - first[0];
    const dy = last[1] - first[1];
    let distance;
    if (dx === 0 && dy === 0) {
      distance = (points[i][0] - first[0]) ** 2 + (points[i][1] - first[1]) ** 2;
    } else {
      const t = clamp(((points[i][0] - first[0]) * dx + (points[i][1] - first[1]) * dy) / (dx * dx + dy * dy), 0, 1);
      distance = (points[i][0] - first[0] - t * dx) ** 2 + (points[i][1] - first[1] - t * dy) ** 2;
    }
    if (distance > max) { index = i; max = distance; }
  }
  if (index < 0) return [first, last];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

function offsetLine(points, offset) {
  if (!offset) return points;
  return points.map((point, index) => {
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const length = Math.hypot(dx, dy) || 1;
    return [point[0] - dy / length * offset, point[1] + dx / length * offset];
  });
}

function pathData(points) {
  if (!points.length) return '';
  let data = `M${points[0][0].toFixed(6)},${points[0][1].toFixed(6)}`;
  for (let i = 1; i < points.length; i += 1) data += `L${points[i][0].toFixed(6)},${points[i][1].toFixed(6)}`;
  return data;
}

export class SchematicMap {
  constructor(container, { onSelect } = {}) {
    this.container = container;
    this.onSelect = typeof onSelect === 'function' ? onSelect : () => {};
    this.width = Math.max(320, container.clientWidth || 800);
    this.height = Math.max(240, container.clientHeight || 600);
    this.region = REGIONS[2];
    this.points = [];
    this.pointById = new Map();
    this.tracks = [];
    this.lineMeta = new Map();
    this.circleById = new Map();
    this.origin = null;
    this.picked = null;
    this.tracksVisible = true;
    this.view = { cx: 0, cy: 0, scale: 1000 };
    this.fitScale = 1000;
    this.hasFit = false;
    this.pointers = new Map();
    this.drag = null;
    this.moved = false;
    this.labelFrame = 0;
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d');

    this.svg = svgEl('svg', { role: 'img', 'aria-label': '日本鐵路路線示意圖，可拖動及縮放' });
    this.svg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
    this.group = svgEl('g');
    this.trackLayer = svgEl('g', { class: 'map-tracks' });
    this.stationLayer = svgEl('g', { class: 'map-stations' });
    this.labelLayer = svgEl('g', { class: 'map-labels', 'pointer-events': 'none' });
    this.group.append(this.trackLayer, this.stationLayer, this.labelLayer);
    this.svg.append(this.group);
    container.append(this.svg);

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this._bindEvents();
  }

  _bindEvents() {
    this.svg.addEventListener('pointerdown', (event) => this.pointerDown(event));
    this.svg.addEventListener('pointermove', (event) => this.pointerMove(event));
    this.svg.addEventListener('pointerup', (event) => this.pointerUp(event));
    this.svg.addEventListener('pointercancel', (event) => this.pointerUp(event));
    this.svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      const rect = this.svg.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.0015);
      this.zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
    }, { passive: false });
  }

  setData({ points, tracks, lines, regionId = 'KNT' }) {
    this.allPoints = points;
    this.allTracks = tracks;
    this.allLines = lines;
    this.lineMeta = new Map(lines.map((line) => [line.id, { company: line.company, line: line.line }]));
    this.setRegion(regionId);
  }

  setRegion(regionId) {
    const region = REGIONS.find((item) => item.id === regionId) || REGIONS[2];
    this.region = region;
    const rawPoints = this.allPoints.filter((point) => pointInRegion(point, region));
    const rawTracks = this.allTracks.filter((track) => track.latlngs.some(([lat, lng]) => (
      lat >= region.minLat && lat <= region.maxLat && lng >= region.minLng && lng <= region.maxLng
    )));
    this.points = rawPoints.map((point) => {
      const [x, y] = warp(...project(point.lat, point.lng));
      return { ...point, x, y, importance: 1 };
    }).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    this.pointById = new Map(this.points.map((point) => [point.id, point]));

    this.tracks = [];
    const laneByName = new Map();
    for (const track of rawTracks) {
      const meta = this.lineMeta.get(track.id) || { company: '', line: '' };
      const key = `${meta.company}|${meta.line}`;
      const lane = laneByName.get(key) || 0;
      laneByName.set(key, lane + 1);
      const projected = track.latlngs.map(([lat, lng]) => warp(...project(lat, lng)));
      const tolerance = 0.00000035;
      const simplified = simplify(projected, tolerance);
      this.tracks.push({
        id: track.id,
        company: meta.company,
        line: meta.line,
        color: colorFor(meta.company, meta.line),
        points: simplified,
        lane: (lane % 5) - 2,
        priority: meta.company && meta.company.includes('旅客鉄道') ? 0 : /地下鉄|都営|メトロ/.test(`${meta.company}${meta.line}`) ? 2 : 1,
      });
    }
    this.tracks.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

    this._scorePoints();
    this._buildLayers();
    this.origin = this.origin && this.pointById.get(this.origin.id) || null;
    this.picked = this.picked && this.pointById.get(this.picked.id) || null;
    this.hasFit = false;
    this.resize();
    this.fitInitial();
  }

  _scorePoints() {
    const cell = 0.01;
    const grid = new Map();
    const keyFor = (lat, lng) => `${Math.floor(lat / cell)}:${Math.floor(lng / cell)}`;
    for (const line of this.allLines) {
      for (const station of line.stations || []) {
        if (!pointInRegion(station, this.region)) continue;
        const key = keyFor(station.lat, station.lng);
        let bucket = grid.get(key);
        if (!bucket) grid.set(key, bucket = []);
        bucket.push({ lat: station.lat, lng: station.lng, name: line.line || line.company || '' });
      }
    }
    for (const point of this.points) {
      const lines = new Set();
      const baseLat = Math.floor(point.lat / cell);
      const baseLng = Math.floor(point.lng / cell);
      for (let lat = baseLat - 1; lat <= baseLat + 1; lat += 1) {
        for (let lng = baseLng - 1; lng <= baseLng + 1; lng += 1) {
          for (const station of grid.get(`${lat}:${lng}`) || []) {
            if (distanceMeters(point, station) <= 450) lines.add(station.name);
          }
        }
      }
      point.importance = lines.size + (MAJOR_NAMES.has(point.name) ? 8 : 0);
    }
  }

  _buildLayers() {
    this.trackLayer.replaceChildren();
    this.stationLayer.replaceChildren();
    this.labelLayer.replaceChildren();
    this.circleById.clear();

    const trackFragment = document.createDocumentFragment();
    for (const track of this.tracks) {
      const offset = track.lane * 0.000075;
      const path = svgEl('path', {
        d: pathData(offsetLine(track.points, offset)),
        fill: 'none',
        stroke: track.color,
        'stroke-width': track.priority === 0 ? 3.6 : 3.1,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
        opacity: 0.92,
        'data-line-id': track.id,
      });
      trackFragment.append(path);
    }
    this.trackLayer.append(trackFragment);
    this.trackLayer.style.display = this.tracksVisible ? '' : 'none';

    const stationFragment = document.createDocumentFragment();
    for (const point of this.points) {
      const circle = svgEl('circle', {
        cx: point.x,
        cy: point.y,
        r: 0.0001,
        fill: '#fff',
        stroke: '#394b45',
        'stroke-width': 0.0001,
        class: `station${point.importance >= 8 ? ' major' : ''}`,
        'data-point-id': point.id,
        'data-map-station': point.name,
        role: 'button',
        tabindex: point.importance >= 8 ? '0' : '-1',
        'aria-label': `選車站 ${point.name}`,
      });
      const title = svgEl('title', {});
      title.textContent = point.name;
      circle.append(title);
      circle.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.moved) return;
        this.onSelect(point);
      });
      circle.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          this.onSelect(point);
        }
      });
      this.circleById.set(point.id, circle);
      stationFragment.append(circle);
    }
    this.stationLayer.append(stationFragment);
    this._updateCircleSize();
  }

  _updateCircleSize() {
    const scale = this.view.scale || 1;
    for (const [id, circle] of this.circleById) {
      const point = this.pointById.get(id);
      const radius = point && point.importance >= 8 ? 5.3 : 4;
      circle.setAttribute('r', (radius / scale).toFixed(7));
      circle.setAttribute('stroke-width', (1.35 / scale).toFixed(7));
    }
  }

  setSelection({ origin = null, picked = null } = {}) {
    this.origin = origin;
    this.picked = picked;
    for (const [id, circle] of this.circleById) {
      const classes = ['station'];
      if (this.pointById.get(id)?.importance >= 8) classes.push('major');
      if (origin && origin.id === id) classes.push('origin');
      if (picked && picked.id === id) classes.push('picked');
      circle.setAttribute('class', classes.join(' '));
    }
    this.scheduleLabels();
  }

  setTracksVisible(visible) {
    this.tracksVisible = !!visible;
    this.trackLayer.style.display = this.tracksVisible ? '' : 'none';
  }

  resize() {
    const width = Math.max(320, this.container.clientWidth || 800);
    const height = Math.max(240, this.container.clientHeight || 600);
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    if (this.hasFit) this.apply(); else this.fitInitial();
  }

  fit() {
    if (!this.points.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const point of this.points) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
    const padding = Math.min(56, Math.max(24, this.width * 0.04));
    const scale = Math.min(
      (this.width - padding * 2) / Math.max(1e-8, maxX - minX),
      (this.height - padding * 2) / Math.max(1e-8, maxY - minY),
    );
    this.fitScale = scale;
    this.view = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale };
    this.hasFit = true;
    this.apply();
  }

  fitBounds(bounds) {
    const candidates = this.points.filter((point) => point.lat >= bounds.minLat && point.lat <= bounds.maxLat
      && point.lng >= bounds.minLng && point.lng <= bounds.maxLng);
    if (candidates.length < 20) { this.fit(); return; }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const point of candidates) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
    const padding = Math.min(56, Math.max(24, this.width * 0.04));
    const scale = Math.min(
      (this.width - padding * 2) / Math.max(1e-8, maxX - minX),
      (this.height - padding * 2) / Math.max(1e-8, maxY - minY),
    );
    this.fitScale = Math.min(scale, this.fitScale || scale);
    this.view = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale };
    this.hasFit = true;
    this.apply();
  }

  fitInitial() {
    if (this.region.id === 'KNT') {
      this.fitBounds({ minLat: 35.25, maxLat: 35.95, minLng: 139.25, maxLng: 140.15 });
    } else {
      this.fit();
    }
  }

  apply() {
    const { cx, cy, scale } = this.view;
    this.group.setAttribute('transform', `translate(${(this.width / 2 - cx * scale).toFixed(3)} ${(this.height / 2 - cy * scale).toFixed(3)}) scale(${scale.toFixed(7)})`);
    this._updateCircleSize();
    this.scheduleLabels();
  }

  zoomAt(screenX, screenY, factor) {
    const scale = clamp(this.view.scale * factor, this.fitScale * 0.6, this.fitScale * 18);
    const worldX = this.view.cx + (screenX - this.width / 2) / this.view.scale;
    const worldY = this.view.cy + (screenY - this.height / 2) / this.view.scale;
    this.view.scale = scale;
    this.view.cx = worldX - (screenX - this.width / 2) / scale;
    this.view.cy = worldY - (screenY - this.height / 2) / scale;
    this.apply();
  }

  zoomBy(factor) {
    this.zoomAt(this.width / 2, this.height / 2, factor);
  }

  focusPoint(point, zoom = 2.6) {
    const target = point && this.pointById.get(point.id);
    if (!target) return;
    this.view.cx = target.x;
    this.view.cy = target.y;
    this.view.scale = Math.max(this.view.scale, this.fitScale * zoom);
    this.apply();
  }

  focusLatLng(lat, lng, zoom = 2.2) {
    const [x, y] = warp(...project(lat, lng));
    this.view.cx = x;
    this.view.cy = y;
    this.view.scale = Math.max(this.view.scale, this.fitScale * zoom);
    this.apply();
  }

  getCenter() {
    const [lat, lng] = inverseProject(...unwarp(this.view.cx, this.view.cy));
    return { lat, lng };
  }

  getZoomRatio() {
    return this.view.scale / this.fitScale;
  }

  pointerDown(event) {
    if (event.target.closest('[data-point-id]')) return;
    this.svg.setPointerCapture?.(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.moved = false;
    if (this.pointers.size === 1) {
      this.drag = { x: event.clientX, y: event.clientY, cx: this.view.cx, cy: this.view.cy };
    } else {
      this.drag = null;
      this.pinch = this._pinchState();
    }
  }

  pointerMove(event) {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2 && this.pinch) {
      const next = this._pinchState();
      if (next.distance > 0 && this.pinch.distance > 0) {
        const rect = this.svg.getBoundingClientRect();
        this.zoomAt(next.x - rect.left, next.y - rect.top, next.distance / this.pinch.distance);
        this.moved = true;
      }
      this.pinch = next;
      return;
    }
    if (!this.drag) return;
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) this.moved = true;
    if (!this.moved) return;
    this.view.cx = this.drag.cx - dx / this.view.scale;
    this.view.cy = this.drag.cy - dy / this.view.scale;
    this.apply();
  }

  pointerUp(event) {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size === 0) {
      this.drag = null;
      window.setTimeout(() => { this.moved = false; }, 0);
    }
  }

  _pinchState() {
    const values = [...this.pointers.values()];
    const dx = values[0].x - values[1].x;
    const dy = values[0].y - values[1].y;
    return { distance: Math.hypot(dx, dy), x: (values[0].x + values[1].x) / 2, y: (values[0].y + values[1].y) / 2 };
  }

  scheduleLabels() {
    if (this.labelFrame) return;
    this.labelFrame = window.requestAnimationFrame(() => {
      this.labelFrame = 0;
      this.renderLabels();
    });
  }

  renderLabels() {
    if (!this.context) return;
    this.labelLayer.replaceChildren();
    if (!this.points.length) return;
    const { cx, cy, scale } = this.view;
    const ratio = this.getZoomRatio();
    const font = clamp(12, 10, 14);
    const overviewLimit = this.region.id === 'HOK' || this.region.id === 'KYU' ? 45 : 60;
    const limit = ratio >= 6 ? 900 : ratio >= 3 ? 520 : ratio >= 1.8 ? 300 : overviewLimit;
    this.context.font = `600 ${font}px "Noto Sans TC", "Noto Sans JP", sans-serif`;
    const candidates = [];
    for (const point of this.points) {
      const x = (point.x - cx) * scale + this.width / 2;
      const y = (point.y - cy) * scale + this.height / 2;
      if (x < -100 || x > this.width + 100 || y < -60 || y > this.height + 60) continue;
      const selected = (this.origin && this.origin.id === point.id) || (this.picked && this.picked.id === point.id);
      candidates.push({ point, x, y, selected, score: point.importance + (selected ? 100 : 0) });
    }
    candidates.sort((a, b) => b.score - a.score || a.point.name.localeCompare(b.point.name, 'ja'));
    const boxes = [];
    const placedNames = [];
    const overlaps = (box) => boxes.some((other) => !(box.x + box.w < other.x || box.x > other.x + other.w || box.y + box.h < other.y || box.y > other.y + other.h));
    let placed = 0;
    const fragment = document.createDocumentFragment();
    for (const candidate of candidates) {
      if (placed >= limit) break;
      const duplicate = placedNames.find((entry) => entry.name === candidate.point.name && Math.hypot(entry.x - candidate.x, entry.y - candidate.y) < 50);
      if (duplicate && !candidate.selected) continue;
      const width = this.context.measureText(candidate.point.name).width;
      const height = font + 5;
      const gap = 5;
      const options = [
        { x: candidate.x + gap, y: candidate.y - height / 2, anchor: 'start' },
        { x: candidate.x - gap - width, y: candidate.y - height / 2, anchor: 'end' },
        { x: candidate.x - width / 2, y: candidate.y - gap - height, anchor: 'middle' },
        { x: candidate.x - width / 2, y: candidate.y + gap, anchor: 'middle' },
      ];
      const choice = options.find((option) => !overlaps({ x: option.x - 3, y: option.y - 2, w: width + 6, h: height + 4 }));
      if (!choice && !candidate.selected) continue;
      const box = choice || options[0];
      boxes.push({ x: box.x - 3, y: box.y - 2, w: width + 6, h: height + 4 });
      placedNames.push({ name: candidate.point.name, x: candidate.x, y: candidate.y });
      const screenX = box.x + (box.anchor === 'end' ? width : box.anchor === 'middle' ? width / 2 : 0);
      const text = svgEl('text', {
        x: screenX / scale + cx - this.width / (2 * scale),
        y: (box.y + height / 2) / scale + cy - this.height / (2 * scale),
        'font-size': font / scale,
        'font-weight': candidate.selected ? 700 : 600,
        'font-family': '"Noto Sans TC", "Noto Sans JP", sans-serif',
        fill: candidate.selected ? '#8a4a00' : '#20302b',
        'text-anchor': box.anchor,
        'dominant-baseline': 'middle',
        'paint-order': 'stroke',
        stroke: '#fff',
        'stroke-width': 2.4 / scale,
        'stroke-linejoin': 'round',
        'data-label-for': candidate.point.id,
      });
      text.textContent = candidate.point.name;
      fragment.append(text);
      placed += 1;
    }
    this.labelLayer.append(fragment);
  }

  destroy() {
    this._resizeObserver.disconnect();
    if (this.labelFrame) window.cancelAnimationFrame(this.labelFrame);
    this.svg.remove();
  }
}
