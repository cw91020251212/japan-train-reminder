import { buildMapData, searchMapPoints, findMapPoint, distanceMeters } from './map-data.js';

const params = new URLSearchParams(location.search);
const embedded = window.parent !== window;
document.body.classList.toggle('embedded', embedded);
const $ = (id) => document.getElementById(id);
const status = (text) => { $('map-status').textContent = text; };
let map, data, picked = null, origin = null;
const fixedOriginName = params.get('fixedOrigin') || null;
let selectingOrigin = params.get('select') === 'origin' && !fixedOriginName;
let retainedDestination = null;
let needsOriginConfirmation = false, originConfirmed = false;
const markers = [], tracks = [];
let trackLayer, markerLayer;
let locating = false;
let cityAnchors = [];

document.addEventListener('keydown', (event) => {
  if (embedded && event.key === 'Escape') {
    event.preventDefault();
    window.parent.postMessage({ type: 'jtr-map-close' }, location.origin);
  }
});

function pointWithIds(name, rawIds) {
  if (!name) return null;
  let ids = [];
  try { ids = JSON.parse(rawIds || '[]'); } catch { /* Ignore invalid optional context. */ }
  return data.points.find((point) => point.name === name && point.ids.some((id) => ids.includes(id)))
    || findMapPoint(data.points, name, map?.getCenter());
}
function updateSelection() {
  $('selected-name').textContent = picked ? picked.name : '點圖上的車站';
  $('origin-label').hidden = !origin && !fixedOriginName;
  $('origin-label').textContent = fixedOriginName ? `${needsOriginConfirmation && !originConfirmed ? '待確認車票起站地點' : '車票起站'}：${fixedOriginName}` : origin ? `起站：${origin.name}` : '';
  $('pick-origin').hidden = !!fixedOriginName && (!needsOriginConfirmation || originConfirmed);
  $('pick-origin').textContent = fixedOriginName ? '確認這個起站' : selectingOrigin ? '下一步：設定提醒' : '設為起站';
  $('pick-origin').classList.toggle('primary', selectingOrigin);
  $('pick-origin').disabled = !picked || !!(fixedOriginName && picked.name !== fixedOriginName) || !!(selectingOrigin && retainedDestination && picked.name === retainedDestination.name);
  $('pick-destination').hidden = selectingOrigin;
  $('pick-destination').disabled = !picked || !!(origin && picked.id === origin.id) || (needsOriginConfirmation && !originConfirmed);
  $('selection-next').hidden = !picked;
  $('selection-next').textContent = selectingOrigin ? retainedDestination && picked?.name === retainedDestination.name ? '上車站與落車站相同，請另選上車站。' : `上車站已選；落車站保留「${retainedDestination?.name || ''}」。`
    : needsOriginConfirmation && !originConfirmed ? '先點票面起站地點，再按「確認這個起站」。'
    : origin && picked?.id === origin.id ? '這是上車站，請另選落車站。' : '按「下一步」確認落車站，返回設定提醒。';
  $('origin-view').hidden = !origin;
}
function selectPoint(point, move = false) {
  picked = point;
  $('search-results').hidden = true;
  $('station-search').blur();
  updateSelection();
  if (move) map.setView([point.lat, point.lng], 15);
  renderStations();
}
function stationMarker(point, labels) {
  const node = document.createElement('div');
  const dot = document.createElement('span');
  dot.className = 'station-dot';
  node.append(dot);
  if (labels || point.id === picked?.id || point.id === origin?.id) {
    const label = document.createElement('span');
    label.className = 'station-name';
    label.textContent = point.name;
    node.append(label);
  }
  const marker = L.marker([point.lat, point.lng], {
    icon: L.divIcon({ html: node, className: `station-marker${point.id === picked?.id ? ' picked' : ''}${point.id === origin?.id ? ' origin' : ''}`, iconSize: null, iconAnchor: [6, 6] }),
    title: point.name, alt: point.name, keyboard: true, riseOnHover: true,
    zIndexOffset: point.id === picked?.id ? 1000 : 0,
  });
  const tooltip = document.createElement('span');
  tooltip.textContent = point.name;
  marker.bindTooltip(tooltip, { direction: 'top' }).on('click', () => selectPoint(point));
  marker.addTo(markerLayer);
  const icon = marker.getElement();
  icon.setAttribute('aria-label', `選車站 ${point.name}`);
  icon.dataset.mapStation = point.name;
  icon.dataset.pointId = point.id;
  markers.push(marker);
}
function renderStations() {
  if (!data || !map) return;
  markerLayer.clearLayers();
  markers.length = 0;
  const bounds = map.getBounds().pad(.05);
  const visible = data.points.filter((point) => bounds.contains([point.lat, point.lng]));
  const zoom = map.getZoom();
  if (zoom < 12 || visible.length > 450) {
    const cells = new Map();
    for (const point of visible) {
      const screen = map.latLngToContainerPoint([point.lat, point.lng]);
      const key = `${Math.floor(screen.x / 44)}:${Math.floor(screen.y / 44)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(point);
    }
    for (const group of cells.values()) {
      if (group.length === 1) { stationMarker(group[0], false); continue; }
      const center = group.reduce((sum, point) => [sum[0] + point.lat / group.length, sum[1] + point.lng / group.length], [0, 0]);
      const label = document.createElement('div');
      label.className = 'cluster';
      label.textContent = `${group.length}站`;
      const marker = L.marker(center, { icon: L.divIcon({ html: label, className: 'cluster-marker', iconSize: [40, 34], iconAnchor: [20, 17] }), title: `放大查看 ${group.length} 個車站` });
      marker.on('click', () => map.setView(center, Math.min(18, zoom + 2))).addTo(markerLayer);
      markers.push(marker);
    }
  } else {
    // Labels may overlap in dense city centres; every dot stays clickable and named on focus.
    for (const point of visible) stationMarker(point, zoom >= 13);
  }
}
function renderTracks() {
  if (!data || !map) return;
  trackLayer.clearLayers();
  if (!$('show-tracks').checked) return;
  const bounds = map.getBounds().pad(.2);
  for (const track of tracks) {
    if (bounds.intersects(track.bounds)) track.layer.addTo(trackLayer);
  }
}
function showSearch() {
  if (!data) return;
  const query = $('station-search').value.trim();
  const list = $('search-results');
  list.replaceChildren();
  list.hidden = !query;
  if (!query) return;
  const matches = searchMapPoints(data.points, query, map.getCenter(), 25);
  if (!matches.length) {
    const note = document.createElement('p');
    note.textContent = '沒有找到這個站；可拖動地圖或換城市。';
    list.append(note);
  }
  for (const point of matches) {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = point.name;
    const distance = document.createElement('small');
    const km = distanceMeters(map.getCenter(), point) / 1000;
    const nearby = cityAnchors.reduce((best, anchor) => !best || distanceMeters(anchor, point) < distanceMeters(best, point) ? anchor : best, null);
    distance.textContent = `${nearby ? `近${nearby.name} · ` : ''}距圖中心 ${km < 1 ? `${Math.round(km * 1000)}m` : `${Math.round(km)}km`}`;
    button.append(name, distance);
    button.addEventListener('click', () => selectPoint(point, true));
    list.append(button);
  }
}
$('search-form').addEventListener('submit', (event) => { event.preventDefault(); showSearch(); });
$('station-search').addEventListener('input', showSearch);
$('places').addEventListener('click', (event) => {
  const button = event.target.closest('[data-city]');
  if (!data || !button) return;
  const point = findMapPoint(data.points, button.dataset.city);
  if (point) {
    $('search-results').hidden = true;
    map.setView([point.lat, point.lng], 13);
    status('直接點站名或圓點揀站；可拖動、放大地圖。');
  }
});
$('origin-view').addEventListener('click', () => { if (origin) map.setView([origin.lat, origin.lng], 14); });
$('show-tracks').addEventListener('change', renderTracks);
$('pick-origin').addEventListener('click', () => {
  if (!picked || (fixedOriginName && (!needsOriginConfirmation || picked.name !== fixedOriginName))) return;
  if (selectingOrigin && retainedDestination) {
    if (picked.name === retainedDestination.name) return;
    finishSelection({ origin: picked, destination: retainedDestination });
    return;
  }
  origin = picked;
  originConfirmed = !!fixedOriginName;
  picked = null;
  updateSelection();
  renderStations();
  status('起站已選好，再點你要落車的站。');
});
$('pick-destination').addEventListener('click', () => {
  if (!picked || (origin && picked.id === origin.id) || (needsOriginConfirmation && !originConfirmed)) return;
  const selection = { origin: fixedOriginName && !originConfirmed ? null : origin, destination: picked };
  finishSelection(selection);
});
function finishSelection(selection) {
  if (embedded) {
    window.parent.postMessage({ type: 'jtr-map-destination', selection }, location.origin);
  } else {
    try {
      sessionStorage.setItem('jtr.mapSelection', JSON.stringify(selection));
      location.assign('/?railmap_apply=1');
    } catch {
      status('無法接回提醒器，請在主頁按「在地圖揀站」再選。');
    }
  }
}
$('locate').addEventListener('click', () => {
  if (!map || locating) return;
  if (!navigator.geolocation) { status('這個瀏覽器不能定位；可按城市或拖動地圖。'); return; }
  locating = true;
  $('locate').disabled = true;
  status('正在找你的位置…');
  navigator.geolocation.getCurrentPosition((position) => {
    locating = false;
    $('locate').disabled = false;
    map.setView([position.coords.latitude, position.coords.longitude], 14);
    status('已移到你附近；點車站選擇。此處不會開始到站提醒。');
  }, () => {
    locating = false;
    $('locate').disabled = false;
    status('未能定位；可按城市、找站名或拖動地圖。');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
});

async function init() {
  if (!window.L) throw new Error('地圖程式未載入，請重新開啟。');
  const responses = await Promise.all([fetch('/data/lines.json'), fetch('/data/stations.json')]);
  if (responses.some((response) => !response.ok)) throw new Error('車站資料未載入，請重新開啟。');
  const [lines, catalog] = await Promise.all(responses.map((response) => response.json()));
  data = buildMapData(lines, catalog);
  if (!data.points.length) throw new Error('沒有可顯示的車站座標。');
  cityAnchors = ['東京','横浜','大阪','京都','名古屋','札幌','博多','広島','福山','徳島','高松','仙台','金沢','長野','新潟','岡山','松山','鹿児島中央','那覇'].map((name) => findMapPoint(data.points, name)).filter(Boolean);
  const defaultPoint = findMapPoint(data.points, '東京') || data.points[0];
  map = L.map('map', { preferCanvas: true, minZoom: 4, maxZoom: 18 }).setView([defaultPoint.lat, defaultPoint.lng], 13);
  markerLayer = L.layerGroup().addTo(map);
  trackLayer = L.layerGroup().addTo(map);
  for (const track of data.tracks) {
    tracks.push({ bounds: L.latLngBounds(track.latlngs), layer: L.polyline(track.latlngs, { color: '#247c76', weight: 3, opacity: .65, interactive: false, smoothFactor: 1.5 }) });
  }
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19, updateWhenIdle: true, keepBuffer: 1,
  }).addTo(map);
  let tileWarningShown = false;
  tiles.on('tileerror', () => {
    if (!tileWarningShown) { tileWarningShown = true; status('底圖暫時未載入，車站及鐵路線仍可點選。'); }
  });
  origin = pointWithIds(fixedOriginName || params.get('origin'), params.get('originIds'));
  picked = pointWithIds(params.get('destination'), params.get('destinationIds'));
  if (selectingOrigin) { retainedDestination = picked; picked = null; selectingOrigin = !!retainedDestination; }
  if (fixedOriginName) {
    const candidates = data.points.filter((point) => point.name === fixedOriginName);
    needsOriginConfirmation = candidates.length > 1 && candidates.some((point) => distanceMeters(point, candidates[0]) > 1500);
    originConfirmed = !!origin && !!params.get('originIds') && origin.ids.some((id) => {
      try { return JSON.parse(params.get('originIds')).includes(id); } catch { return false; }
    });
    if (needsOriginConfirmation && !originConfirmed) { origin = null; picked = null; }
  }
  if (origin) map.setView([origin.lat, origin.lng], 14);
  else if (picked) map.setView([picked.lat, picked.lng], 14);
  else if (retainedDestination) map.setView([retainedDestination.lat, retainedDestination.lng], 14);
  $('station-search').disabled = false;
  map.on('moveend', () => { renderTracks(); renderStations(); });
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
  map.on('click', () => { $('search-results').hidden = true; });
  updateSelection();
  renderTracks();
  renderStations();
  if (needsOriginConfirmation && !originConfirmed) {
    status(`車票起站「${fixedOriginName}」有同名地點，先點圖上正確的起站並確認，再選落車站。`);
    $('station-search').value = fixedOriginName;
    showSearch();
  } else status(selectingOrigin ? `落車站「${retainedDestination?.name || ''}」已保留，請點你上車的站。` : fixedOriginName ? `已保留車票起站「${fixedOriginName}」，直接點圖上落車站。` : '直接點站名或圓點揀站；可拖動、放大地圖。');
}
init().catch((error) => { status(error.message || '地圖未能載入，請重新開啟。'); $('locate').disabled = true; });
