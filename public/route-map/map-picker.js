import { buildMapData, searchMapPoints, findMapPoint, distanceMeters, routeStations } from './map-data.js';

const params = new URLSearchParams(location.search);
const selectionPurpose = params.get('select') === 'origin' ? 'origin' : 'destination';
const embedded = window.parent !== window;
document.body.classList.toggle('embedded', embedded);
const $ = (id) => document.getElementById(id);
const status = (text) => { $('map-status').textContent = text; };
function setSearchResultsOpen(open) {
  $('search-results').hidden = !open;
  document.body.classList.toggle('search-open', open);
}
let map, data, picked = null, origin = null;
const fixedOriginName = params.get('fixedOrigin') || null;
let needsOriginConfirmation = false, originConfirmed = false;
let retainedDestination = null;
const markers = [], tracks = [];
let trackLayer, markerLayer;
let locating = false;
let cityAnchors = [];
let originRoutes = [];
let activeRoute = null;
let originRoute = null;
let pickedRoute = null;

function applyMapFullscreen(on) {
  document.body.classList.toggle('map-fullscreen', on);
  requestAnimationFrame(() => map?.invalidateSize());
  setTimeout(() => map?.invalidateSize(), 80);
}

window.addEventListener('message', (event) => {
  if (!embedded || event.origin !== location.origin || event.source !== window.parent) return;
  if (event.data?.type !== 'jtr-map-fullscreen') return;
  applyMapFullscreen(event.data.on === true);
});

document.addEventListener('keydown', (event) => {
  if (embedded && event.key === 'Escape') {
    event.preventDefault();
    if (document.body.classList.contains('map-fullscreen')) {
      applyMapFullscreen(false);
      window.parent.postMessage({ type: 'jtr-map-fullscreen', on: false }, location.origin);
      return;
    }
    window.parent.postMessage({ type: 'jtr-map-close' }, location.origin);
  }
});

function pointWithIds(name, rawIds) {
  if (!name) return null;
  let ids = [];
  try { ids = JSON.parse(rawIds || '[]'); } catch { /* Ignore invalid optional context. */ }
  const identified = data.points.find((point) => point.name === name && point.ids.some((id) => ids.includes(id)));
  if (identified || ids.length) return identified || null;
  return findMapPoint(data.points, name, map?.getCenter());
}

function routeLabel(route) {
  return [route?.company, route?.line].filter(Boolean).join(' · ') || '這條路線';
}

function routesAt(point) {
  if (!point || !data) return [];
  return (data.routesByPoint.get(point.id) || []).filter((route) => route.pointIds.length > 1);
}

function renderPickedRouteChooser() {
  const label = $('destination-line-label');
  const chooser = $('destination-line-chooser');
  const routes = routesAt(picked);
  const show = !!picked && routes.length > 1 && (!!origin || selectionPurpose === 'destination');
  label.hidden = !show;
  chooser.replaceChildren();
  if (!show) {
    pickedRoute = null;
    return;
  }
  if (!pickedRoute || !routes.some((route) => route.id === pickedRoute.id)) {
    pickedRoute = (activeRoute && routes.find((route) => route.id === activeRoute.id)) || routes[0];
  }
  for (const route of routes) {
    const option = document.createElement('option');
    option.value = route.id;
    option.textContent = routeLabel(route);
    chooser.append(option);
  }
  chooser.value = pickedRoute.id;
}

function syncSearchSelection() {
  for (const button of $('search-results').querySelectorAll('button[data-point-id]')) {
    const selected = !!picked && picked.id === button.dataset.pointId;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
  }
}

function renderLinePanel() {
  document.body.classList.toggle('has-origin', !!origin);
  const panel = $('line-panel');
  const base = origin || (selectionPurpose === 'origin' ? picked : null);
  if (!base || !data) {
    panel.hidden = true;
    originRoutes = [];
    activeRoute = null;
    pickedRoute = null;
    renderPickedRouteChooser();
    renderTracks();
    $('station-search').placeholder = '站名，例如 新宿';
    return;
  }
  originRoutes = routesAt(base).slice().sort((a, b) =>
    b.pointIds.length - a.pointIds.length || routeLabel(a).localeCompare(routeLabel(b), 'ja'));
  if (!originRoutes.length) {
    panel.hidden = true;
    activeRoute = null;
    pickedRoute = null;
    renderPickedRouteChooser();
    renderTracks();
    $('station-search').placeholder = '站名，例如 新宿';
    return;
  }
  if (!activeRoute || !originRoutes.some((route) => route.id === activeRoute.id)) {
    activeRoute = (origin && originRoute && originRoutes.find((route) => route.id === originRoute.id))
      || (picked && originRoutes.find((route) => route.pointIds.includes(picked.id)))
      || originRoutes[0];
  }
  panel.hidden = originRoutes.length < 2;
  const chooser = $('line-chooser');
  chooser.replaceChildren();
  for (const route of originRoutes) {
    const option = document.createElement('option');
    option.value = route.id;
    option.textContent = routeLabel(route);
    chooser.append(option);
  }
  chooser.hidden = originRoutes.length < 2;
  chooser.value = activeRoute.id;
  const stations = routeStations(data.points, activeRoute);
  $('line-panel-hint').textContent = `${routeLabel(activeRoute)} · ${stations.length} 個車站；直接點沿線落車站。`;
  $('station-search').placeholder = '沿線車站：輸入或選擇';
  renderPickedRouteChooser();
  renderTracks();
}

function updateSelection() {
  document.body.classList.toggle('has-picked', !!picked);
  const showOriginConfirmation = !!(picked && fixedOriginName && needsOriginConfirmation && !originConfirmed);
  const showDestinationConfirmation = !!(picked
    && !(selectionPurpose === 'origin' && !origin)
    && !(needsOriginConfirmation && !originConfirmed));
  $('selected-name').textContent = picked ? picked.name
    : selectionPurpose === 'origin' && origin ? '點沿線車站揀落車站' : '點圖上的車站';
  $('origin-label').hidden = !origin && !fixedOriginName;
  $('origin-label').textContent = fixedOriginName ? `${needsOriginConfirmation && !originConfirmed ? '待確認車票起站地點' : '車票起站'}：${fixedOriginName}` : origin ? `起站：${origin.name}` : '';
  $('pick-origin').hidden = !showOriginConfirmation;
  $('pick-origin').textContent = fixedOriginName ? '確認這個起站' : '設為起站';
  $('pick-origin').disabled = !picked || !!(fixedOriginName && picked.name !== fixedOriginName);
  $('pick-destination').hidden = !showDestinationConfirmation;
  $('pick-destination').textContent = '選為落車站';
  $('pick-destination').disabled = !picked || (selectionPurpose === 'origin' && !origin) || !!(origin && picked.id === origin.id) || (needsOriginConfirmation && !originConfirmed);
  $('pick-origin').parentElement.hidden = !showOriginConfirmation && !showDestinationConfirmation;
  $('origin-view').hidden = !origin;
  syncSearchSelection();
}
function selectPoint(point, move = false, keepResults = false) {
  if (selectionPurpose === 'origin' && !origin && !fixedOriginName) {
    origin = point;
    picked = retainedDestination && retainedDestination.id !== point.id ? retainedDestination : null;
    retainedDestination = null;
    pickedRoute = null;
    originRoute = null;
    activeRoute = null;
    $('station-search').value = '';
    $('station-search').blur();
    setSearchResultsOpen(false);
    updateSelection();
    if (move) map.setView([point.lat, point.lng], 15);
    renderStations();
    renderLinePanel();
    originRoute = activeRoute;
    updateSelection();
    showSearch();
    status(picked ? `起站「${point.name}」已選；保留落車站「${picked.name}」，確認或直接點其他站。` : activeRoute
      ? `起站「${point.name}」已選；直接點${routeLabel(activeRoute)}沿線落車站。`
      : `起站「${point.name}」已選；直接點落車站，或搜尋站名。`);
    return;
  }
  picked = point;
  pickedRoute = null;
  if (!keepResults) {
    setSearchResultsOpen(false);
    $('station-search').blur();
  }
  updateSelection();
  if (move) map.setView([point.lat, point.lng], 15);
  renderStations();
  renderLinePanel();
  if (keepResults) showSearch();
}
function stationMarker(point, showLabel) {
  const node = document.createElement('div');
  const dot = document.createElement('span');
  dot.className = 'station-dot';
  node.append(dot);
  if (showLabel) {
    const label = document.createElement('span');
    label.className = 'station-name';
    label.textContent = point.name;
    node.append(label);
  }
  const marker = L.marker([point.lat, point.lng], {
    icon: L.divIcon({ html: node, className: `station-marker${point.id === picked?.id ? ' picked' : ''}${point.id === origin?.id ? ' origin' : ''}`, iconSize: [20, 20], iconAnchor: [10, 10] }),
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
function labelBox(point, screen) {
  const width = Math.max(44, point.name.length * 13 + 12);
  return { left: screen.x + 14, top: screen.y - 8, right: screen.x + 14 + width, bottom: screen.y + 13 };
}
function boxesOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}
function renderStations() {
  if (!data || !map) return;
  markerLayer.clearLayers();
  markers.length = 0;
  const bounds = map.getBounds().pad(.05);
  const visible = data.points.filter((point) => bounds.contains([point.lat, point.lng]));
  const zoom = map.getZoom();
  const pinned = visible.filter((point) => point.id === picked?.id || point.id === origin?.id);
  const rest = visible.filter((point) => !pinned.includes(point));
  const labelBoxes = [];
  const hitBoxes = visible.map((point) => {
    const screen = map.latLngToContainerPoint([point.lat, point.lng]);
    return { id: point.id, left: screen.x - 10, top: screen.y - 10, right: screen.x + 10, bottom: screen.y + 10 };
  });
  const canLabel = (point, screen, force = false) => {
    if (!force && zoom < 13) return false;
    const box = labelBox(point, screen);
    if (hitBoxes.some((hit) => hit.id !== point.id && boxesOverlap(box, hit))) return false;
    if (!force && labelBoxes.some((other) => boxesOverlap(box, other))) return false;
    labelBoxes.push(box);
    return true;
  };
  for (const point of pinned) {
    const screen = map.latLngToContainerPoint([point.lat, point.lng]);
    stationMarker(point, canLabel(point, screen, true));
  }
  if (zoom < 12 || visible.length > 450) {
    const cells = new Map();
    for (const point of rest) {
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
    // Dots stay clickable at every zoom; labels are added only when they do not collide.
    for (const point of rest) {
      const screen = map.latLngToContainerPoint([point.lat, point.lng]);
      stationMarker(point, canLabel(point, screen));
    }
  }
  // Final measured pass: keep the first (pinned-first) label when actual boxes touch.
  const placedLabels = [];
  for (const marker of markerLayer.getLayers()) {
    const label = marker.getElement()?.querySelector('.station-name');
    if (!label) continue;
    const r = label.getBoundingClientRect();
    const box = { left: r.left - 1, top: r.top - 1, right: r.right + 1, bottom: r.bottom + 1 };
    if (placedLabels.some((other) => boxesOverlap(box, other))) label.style.display = 'none';
    else placedLabels.push(box);
  }
}
function renderTracks() {
  if (!data || !map || !trackLayer) return;
  trackLayer.clearLayers();
  if (!$('show-tracks').checked) return;
  const bounds = map.getBounds().pad(.2);
  const highlighted = new Set([originRoute?.id, activeRoute?.id, pickedRoute?.id].filter(Boolean));
  for (const track of tracks) {
    if (!bounds.intersects(track.bounds)) continue;
    const isHighlighted = highlighted.has(track.id);
    track.casing.setStyle({ weight: isHighlighted ? 9 : 7, opacity: isHighlighted ? .95 : .82 }).addTo(trackLayer);
    track.layer.setStyle({
      color: isHighlighted ? '#c2410c' : '#0f766e',
      weight: isHighlighted ? 5 : 4,
      opacity: isHighlighted ? 1 : .9,
    }).addTo(trackLayer);
  }
}
function appendSearchResult(list, point, lineStation = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.pointId = point.id;
  button.className = `result${lineStation ? ' line-station' : ''}${picked?.id === point.id ? ' active' : ''}`;
  button.setAttribute('aria-selected', picked?.id === point.id ? 'true' : 'false');
  const name = document.createElement('span');
  name.textContent = point.name;
  const detail = document.createElement('small');
  if (lineStation) {
    detail.textContent = '沿線車站 · 按此選為落車站';
  } else {
    const km = distanceMeters(map.getCenter(), point) / 1000;
    const nearby = cityAnchors.reduce((best, anchor) => !best || distanceMeters(anchor, point) < distanceMeters(best, point) ? anchor : best, null);
    const lines = (data.routesByPoint.get(point.id) || []).map(routeLabel);
    const lineText = lines.length ? `${lines.join(' / ')} · ` : '';
    detail.textContent = `${lineText}${nearby ? `近${nearby.name} · ` : ''}距圖中心 ${km < 1 ? `${Math.round(km * 1000)}m` : `${Math.round(km)}km`}`;
  }
  button.append(name, detail);
  button.addEventListener('click', () => selectPoint(point, true));
  list.append(button);
}

function appendSearchGroup(list, text, count) {
  const label = document.createElement('p');
  label.className = 'search-group-label';
  label.textContent = text;
  if (Number.isFinite(count)) {
    const detail = document.createElement('small');
    detail.textContent = `（${count} 站）`;
    label.append(detail);
  }
  list.append(label);
}

function showSearch() {
  if (!data) return;
  const query = $('station-search').value.trim();
  const list = $('search-results');
  list.replaceChildren();
  const routePoints = activeRoute ? routeStations(data.points, activeRoute) : [];
  const lineMatches = routePoints.filter((point) => !query || point.name.includes(query));
  setSearchResultsOpen(!!query || document.activeElement === $('station-search'));
  if (list.hidden) return;

  if (activeRoute) {
    appendSearchGroup(list, `沿線：${routeLabel(activeRoute)}`, lineMatches.length);
    if (lineMatches.length) {
      for (const point of lineMatches) appendSearchResult(list, point, true);
    } else {
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = `這條線沒有符合「${query}」的車站；下面可搜尋其他路線。`;
      list.append(note);
    }
  }

  if (query) {
    const shownIds = new Set(lineMatches.map((point) => point.id));
    const others = searchMapPoints(data.points, query, map.getCenter(), 25)
      .filter((point) => !shownIds.has(point.id));
    if (others.length) {
      appendSearchGroup(list, activeRoute ? '其他路線車站（可能要轉乘）' : '搜尋結果');
      for (const point of others) appendSearchResult(list, point);
    }
    if (!activeRoute && !others.length) {
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = '沒有找到這個站；可拖動地圖或換城市。';
      list.append(note);
    }
  }
}
$('search-form').addEventListener('submit', (event) => { event.preventDefault(); showSearch(); });
$('station-search').addEventListener('input', showSearch);
$('station-search').addEventListener('focus', () => {
  if (!$('station-search').value.trim() && activeRoute) showSearch();
});
$('places').addEventListener('click', (event) => {
  const button = event.target.closest('[data-city]');
  if (!data || !button) return;
  const point = findMapPoint(data.points, button.dataset.city);
  if (point) {
    setSearchResultsOpen(false);
    map.setView([point.lat, point.lng], 13);
    status('直接點站名或圓點揀站；可拖動、放大地圖。');
  }
});
$('origin-view').addEventListener('click', () => { if (origin) map.setView([origin.lat, origin.lng], 14); });
$('show-tracks').addEventListener('change', renderTracks);
$('line-chooser').addEventListener('change', () => {
  const route = originRoutes.find((candidate) => candidate.id === $('line-chooser').value);
  if (!route) return;
  activeRoute = route;
  originRoute = route;
  pickedRoute = null;
  if (picked && !route.pointIds.includes(picked.id)) picked = null;
  $('station-search').value = '';
  updateSelection();
  renderStations();
  renderLinePanel();
  showSearch();
  status(`已切換到${routeLabel(route)}；直接點沿線落車站，或搜尋站名。`);
});
$('destination-line-chooser').addEventListener('change', () => {
  const route = routesAt(picked).find((candidate) => candidate.id === $('destination-line-chooser').value);
  if (!route) return;
  pickedRoute = route;
  renderTracks();
  status(`已選落車線：${routeLabel(route)}。確認後會用這條線接駁。`);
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
function finishDestinationSelection(point, route) {
  const destinationRoute = route && route.pointIds.includes(point.id) ? route : null;
  finishSelection({
    origin: fixedOriginName && !originConfirmed ? null : origin && {
      ...origin, company: originRoute?.company, line: originRoute?.line,
    },
    destination: { ...point, company: destinationRoute?.company, line: destinationRoute?.line },
  });
}
$('pick-origin').addEventListener('click', () => {
  if (!picked || (fixedOriginName && (!needsOriginConfirmation || picked.name !== fixedOriginName))) return;
  origin = picked;
  originRoute = activeRoute;
  originConfirmed = !!fixedOriginName;
  picked = null;
  pickedRoute = null;
  activeRoute = null;
  $('station-search').value = '';
  updateSelection();
  renderStations();
  renderLinePanel();
  showSearch();
  status(activeRoute
    ? `起站已選好；直接點${routeLabel(activeRoute)}沿線落車站。`
    : '起站已選好，但找不到這條路線的站序；請直接搜尋或點地圖揀落車站。');
});
$('pick-destination').addEventListener('click', () => {
  if (!picked || (origin && picked.id === origin.id) || (needsOriginConfirmation && !originConfirmed)) return;
  const destinationRoute = pickedRoute && pickedRoute.pointIds.includes(picked.id)
    ? pickedRoute
    : activeRoute && activeRoute.pointIds.includes(picked.id) ? activeRoute : null;
  finishDestinationSelection(picked, destinationRoute);
});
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
  trackLayer = L.layerGroup().addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  for (const track of data.tracks) {
    tracks.push({
      id: track.id,
      bounds: L.latLngBounds(track.latlngs),
      casing: L.polyline(track.latlngs, { color: '#fff', weight: 7, opacity: .82, interactive: false, smoothFactor: 1.2 }),
      layer: L.polyline(track.latlngs, { color: '#0f766e', weight: 4, opacity: .9, interactive: false, smoothFactor: 1.2 }),
    });
  }
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19, updateWhenIdle: true, keepBuffer: 1,
  }).addTo(map);
  let tileWarningShown = false;
  tiles.on('tileerror', () => {
    if (!tileWarningShown) { tileWarningShown = true; status('底圖暫時未載入，車站及鐵路線仍可點選。'); }
  });
  const requestedOrigin = pointWithIds(fixedOriginName || params.get('origin'), params.get('originIds'));
  const chooseNewOrigin = selectionPurpose === 'origin' && !fixedOriginName;
  retainedDestination = chooseNewOrigin ? pointWithIds(params.get('destination'), params.get('destinationIds')) : null;
  origin = chooseNewOrigin ? null : requestedOrigin;
  picked = chooseNewOrigin ? null : pointWithIds(params.get('destination'), params.get('destinationIds'));
  if (fixedOriginName) {
    const candidates = data.points.filter((point) => point.name === fixedOriginName);
    needsOriginConfirmation = candidates.length > 1 && candidates.some((point) => distanceMeters(point, candidates[0]) > 1500);
    originConfirmed = !!origin && !!params.get('originIds') && origin.ids.some((id) => {
      try { return JSON.parse(params.get('originIds')).includes(id); } catch { return false; }
    });
    if (needsOriginConfirmation && !originConfirmed) { origin = null; picked = null; }
  }
  if (origin) map.setView([origin.lat, origin.lng], 14);
  else if (chooseNewOrigin && requestedOrigin) map.setView([requestedOrigin.lat, requestedOrigin.lng], 14);
  else if (picked) map.setView([picked.lat, picked.lng], 14);
  $('station-search').disabled = false;
  map.on('moveend', () => { renderTracks(); renderStations(); });
  map.on('click', () => setSearchResultsOpen(false));
  updateSelection();
  renderTracks();
  renderStations();
  renderLinePanel();
  if (needsOriginConfirmation && !originConfirmed) {
    status(`車票起站「${fixedOriginName}」有同名地點，先點圖上正確的起站並確認，再選落車站。`);
    $('station-search').value = fixedOriginName;
    showSearch();
  } else if (activeRoute && origin) {
    showSearch();
    status(`已保留起站「${origin.name}」；直接點${routeLabel(activeRoute)}沿線落車站，或搜尋站名。`);
  } else status(fixedOriginName ? `已保留車票起站「${fixedOriginName}」，直接點圖上落車站。` : selectionPurpose === 'origin' ? '先點上車站，再點沿線落車站。' : '直接點站名或圓點揀站；可拖動、放大地圖。');
}
init().catch((error) => { status(error.message || '地圖未能載入，請重新開啟。'); $('locate').disabled = true; });
