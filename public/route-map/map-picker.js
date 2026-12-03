import { buildMapData, searchMapPoints, findMapPoint, distanceMeters, routeStations } from './map-data.js';
import { SchematicMap, REGIONS } from './schematic-map.js';

const params = new URLSearchParams(location.search);
const embedded = window.parent !== window;
document.body.classList.toggle('embedded', embedded);
const $ = (id) => document.getElementById(id);
const status = (text) => { $('map-status').textContent = text; };
let map = null;
let data = null;
let picked = null;
let origin = null;
const fixedOriginName = params.get('fixedOrigin') || null;
let selectingOrigin = params.get('select') === 'origin' && !fixedOriginName;
let retainedDestination = null;
let needsOriginConfirmation = false;
let originConfirmed = false;
let locating = false;
let cityAnchors = [];
let originRoutes = [];
let activeRoute = null;

function inRegion(point, region) {
  return point.lat >= region.minLat && point.lat <= region.maxLat
    && point.lng >= region.minLng && point.lng <= region.maxLng;
}

function regionFor(point) {
  return REGIONS.find((region) => inRegion(point, region)) || null;
}

function routeLabel(route) {
  return [route?.company, route?.line].filter(Boolean).join(' · ') || '這條路線';
}

function routesAt(point) {
  if (!point || !data) return [];
  return (data.routesByPoint.get(point.id) || []).filter((route) => route.pointIds.length > 1);
}

function syncLinePanelSelection() {
  for (const button of $('line-stations').querySelectorAll('button[data-point-id]')) {
    const selected = !!picked && picked.id === button.dataset.pointId;
    button.classList.toggle('picked', selected);
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
  }
}

function renderLinePanel() {
  const panel = $('line-panel');
  if (!origin || selectingOrigin || !data) {
    panel.hidden = true;
    originRoutes = [];
    activeRoute = null;
    return;
  }

  originRoutes = routesAt(origin).slice().sort((a, b) =>
    b.pointIds.length - a.pointIds.length || routeLabel(a).localeCompare(routeLabel(b), 'ja'));
  if (!originRoutes.length) {
    panel.hidden = true;
    activeRoute = null;
    return;
  }
  if (!activeRoute || !originRoutes.some((route) => route.id === activeRoute.id)) {
    activeRoute = (picked && originRoutes.find((route) => route.pointIds.includes(picked.id))) || originRoutes[0];
  }
  panel.hidden = false;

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
  const first = stations[0];
  const last = stations[stations.length - 1];
  $('line-panel-hint').textContent = `${routeLabel(activeRoute)} · ${first?.name || ''} ⇄ ${last?.name || ''}；點站名後按「下一步」`;

  const list = $('line-stations');
  list.replaceChildren();
  for (const point of stations) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pointId = point.id;
    button.setAttribute('role', 'option');
    button.textContent = point.name;
    if (point.id === origin.id) {
      button.classList.add('origin');
      button.disabled = true;
      button.setAttribute('aria-label', `${point.name}，上車站`);
    } else {
      button.setAttribute('aria-label', `選 ${point.name} 為落車站`);
      button.addEventListener('click', () => {
        selectPoint(point, true);
        status(`已選「${point.name}」為落車站；按「下一步」返回設定提醒。`);
      });
    }
    list.append(button);
  }
  syncLinePanelSelection();
  requestAnimationFrame(() => {
    const current = list.querySelector('.picked') || list.querySelector('.origin');
    if (current) list.scrollLeft = Math.max(0, current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2);
  });
}

function focusPoint(point, zoom = 2.6) {
  if (!point) return;
  const region = regionFor(point);
  if (region && map.region.id !== region.id) {
    map.setRegion(region.id);
    $('region-select').value = region.id;
  }
  map.focusPoint(point, zoom);
}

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
  syncLinePanelSelection();
}

function selectPoint(point, move = true) {
  picked = point;
  $('search-results').hidden = true;
  $('station-search').blur();
  if (move) focusPoint(point);
  map.setSelection({ origin, picked });
  updateSelection();
}

function showSearch() {
  if (!data || !map) return;
  const query = $('station-search').value.trim();
  const list = $('search-results');
  list.replaceChildren();
  list.hidden = !query;
  if (!query) return;
  const center = map.getCenter();
  const matches = searchMapPoints(data.points, query, center, 25);
  if (!matches.length) {
    const note = document.createElement('p');
    note.textContent = '沒有找到這個站；可切換地區、拖動地圖或換個站名。';
    list.append(note);
  }
  for (const point of matches) {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = point.name;
    const detail = document.createElement('small');
    const km = distanceMeters(center, point) / 1000;
    const nearby = cityAnchors.reduce((best, anchor) => !best || distanceMeters(anchor, point) < distanceMeters(best, point) ? anchor : best, null);
    detail.textContent = `${nearby ? `近${nearby.name} · ` : ''}${km < 1 ? `${Math.round(km * 1000)}m` : `${Math.round(km)}km`}`;
    button.append(name, detail);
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
    focusPoint(point, 2.4);
    status('已移到' + point.name + '；點站名或圓點揀站，可拖動、縮放地圖。');
  }
});
$('origin-view').addEventListener('click', () => { if (origin) focusPoint(origin, 2.6); });
$('show-tracks').addEventListener('change', () => map && map.setTracksVisible($('show-tracks').checked));
$('region-select').addEventListener('change', () => {
  if (!map) return;
  map.setRegion($('region-select').value);
  if (picked && !inRegion(picked, map.region)) picked = null;
  map.setSelection({ origin, picked });
  updateSelection();
  status('已切換到' + $('region-select').selectedOptions[0].textContent + '；點站名或圓點揀站。');
});
$('line-chooser').addEventListener('change', () => {
  const route = originRoutes.find((candidate) => candidate.id === $('line-chooser').value);
  if (!route) return;
  activeRoute = route;
  picked = null;
  map.setSelection({ origin, picked });
  updateSelection();
  renderLinePanel();
  status(`已切換到${routeLabel(route)}；點沿線車站做落車站。`);
});
$('zoom-in').addEventListener('click', () => map && map.zoomBy(1.45));
$('zoom-out').addEventListener('click', () => map && map.zoomBy(1 / 1.45));
$('zoom-fit').addEventListener('click', () => map && map.fit());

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
  activeRoute = null;
  map.setSelection({ origin, picked });
  updateSelection();
  renderLinePanel();
  status(activeRoute
    ? `起站已選好；已列出${routeLabel(activeRoute)}沿線車站，點一個做落車站，或直接在地圖點。`
    : '起站已選好，但找不到這條路線的站序；請直接在地圖或搜尋揀落車站。');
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
  if (!navigator.geolocation) { status('這個瀏覽器不能定位；可切換地區或拖動地圖。'); return; }
  locating = true;
  $('locate').disabled = true;
  status('正在找你的位置…');
  navigator.geolocation.getCurrentPosition((position) => {
    locating = false;
    $('locate').disabled = false;
    map.focusLatLng(position.coords.latitude, position.coords.longitude, 2.4);
    status('已移到你附近；點車站選擇。此處不會開始到站提醒。');
  }, () => {
    locating = false;
    $('locate').disabled = false;
    status('未能定位；可切換地區、找站名或拖動地圖。');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
});

document.addEventListener('keydown', (event) => {
  if (embedded && event.key === 'Escape') {
    event.preventDefault();
    window.parent.postMessage({ type: 'jtr-map-close' }, location.origin);
  }
});

async function init() {
  const responses = await Promise.all([fetch('/data/lines.json'), fetch('/data/stations.json')]);
  if (responses.some((response) => !response.ok)) throw new Error('車站資料未載入，請重新開啟。');
  const [lines, catalog] = await Promise.all(responses.map((response) => response.json()));
  data = buildMapData(lines, catalog);
  if (!data.points.length) throw new Error('沒有可顯示的車站座標。');
  cityAnchors = ['東京', '横浜', '大宮', '千葉', '八王子', '水戸', '宇都宮', '高崎', '小田原', '成田', '静岡', '名古屋']
    .map((name) => findMapPoint(data.points, name)).filter(Boolean);

  map = new SchematicMap($('map'), { onSelect: (point) => selectPoint(point, false) });
  map.setData({ points: data.points, tracks: data.tracks, lines, regionId: params.get('region') || 'KNT' });
  if ($('region-select').value !== map.region.id) $('region-select').value = map.region.id;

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
  if (origin) focusPoint(origin, 2.6);
  else if (picked) focusPoint(picked, 2.6);
  else if (retainedDestination) focusPoint(retainedDestination, 2.6);
  $('station-search').disabled = false;
  map.setSelection({ origin, picked });
  updateSelection();
  renderLinePanel();
  if (needsOriginConfirmation && !originConfirmed) {
    status(`車票起站「${fixedOriginName}」有同名地點，先點圖上正確的起站並確認，再選落車站。`);
    $('station-search').value = fixedOriginName;
    showSearch();
  } else status(selectingOrigin ? `落車站「${retainedDestination?.name || ''}」已保留，請點你上車的站。` : fixedOriginName ? `已保留車票起站「${fixedOriginName}」，直接點圖上落車站。` : '直接點站名或圓點揀站；可拖動、縮放地圖。');
}

init().catch((error) => { status(error.message || '地圖未能載入，請重新開啟。'); $('locate').disabled = true; });
