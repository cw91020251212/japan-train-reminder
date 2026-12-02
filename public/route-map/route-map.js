(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const ui = {
    search: byId('station-search'), category: byId('category-filter'), company: byId('company-filter'), line: byId('line-filter'),
    results: byId('search-results'), count: byId('results-count'), resultsEmpty: byId('results-empty'), status: byId('load-status'),
    routeSummary: byId('route-summary'), routeCompany: document.querySelector('.route-company'), routeName: document.querySelector('.route-name'),
    routeEmpty: byId('route-empty'), track: byId('station-track'), sequence: byId('station-sequence'),
    origin: byId('origin-select'), destination: byId('destination-select'), swap: byId('swap-stations'),
    journey: byId('journey-summary'), transfer: byId('transfer-warning'), apply: byId('apply-destination'), applyStatus: byId('apply-status'),
  };

  let routes = [];
  let stationRows = [];
  let stationRowsByPathIndex = new Map();
  let activeRoute = null;
  let routeStops = [];

  const asText = (value) => value == null ? '' : String(value);
  const routeId = (route) => asText(route.pathId ?? route.id);
  const identityId = (station) => asText(station.id || `${station.pathId}:${station.lineIndex}`);

  function categoryFor(company, line) {
    const text = `${company || ''} ${line || ''}`;
    if (/(JR|旅客鉄道|貨物鉄道)/i.test(text)) return 'jr';
    if (/(地下鉄|メトロ|Metro|都営)/i.test(text)) return 'metro';
    return 'other';
  }

  function setOption(select, value, label, disabled = false) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    option.disabled = disabled;
    select.append(option);
  }

  function routeById(id) {
    return routes.find((route) => routeId(route) === asText(id)) || null;
  }

  function routeForStation(station) {
    return routeById(station.pathId);
  }

  function routeStations(route) {
    const path = routeId(route);
    return (route.stations || []).map((stop, index) => {
      const idx = Number(index);
      const candidates = (stationRowsByPathIndex.get(`${path}\u001f${idx}`) || []).filter((candidate) => candidate.company === asText(route.company) && candidate.line === asText(route.line));
      const rideable = candidates.some((candidate) => candidate.rideable === true);
      const identity = candidates.find((candidate) => candidate.rideable === true) || candidates[0] || null;
      const identityStatus = !candidates.length ? 'missing' : rideable ? 'rideable' : 'flagged';
      return {
        pathId: path,
        lineIndex: idx,
        name: asText(stop && stop.name),
        company: asText(route.company),
        line: asText(route.line),
        rideable,
        candidates,
        identity,
        identityStatus,
        key: `${path}\u001f${idx}\u001f${asText(route.company)}\u001f${asText(route.line)}`,
      };
    });
  }

  function filteredRoutes() {
    const category = ui.category.value;
    const company = ui.company.value;
    return routes.filter((route) => (!category || category === 'all' || categoryFor(route.company, route.line) === category)
      && (!company || asText(route.company) === company));
  }

  function refreshCompanies() {
    const previous = ui.company.value;
    ui.company.replaceChildren();
    setOption(ui.company, '', '全部公司');
    const companies = [...new Set(routes.filter((route) => ui.category.value === 'all' || categoryFor(route.company, route.line) === ui.category.value).map((route) => asText(route.company)))].sort((a, b) => a.localeCompare(b, 'ja'));
    companies.forEach((name) => setOption(ui.company, name, name));
    if (companies.includes(previous)) ui.company.value = previous;
    refreshLines();
  }

  function refreshLines() {
    const previous = ui.line.value;
    const choices = filteredRoutes().slice().sort((a, b) => `${a.line || ''} ${a.id || a.pathId}`.localeCompare(`${b.line || ''} ${b.id || b.pathId}`, 'ja'));
    ui.line.replaceChildren();
    setOption(ui.line, '', choices.length ? '選擇路線' : '沒有符合的路線', !choices.length);
    choices.forEach((route) => {
      const id = routeId(route);
      const label = `${asText(route.line) || '未命名路線'} · ${asText(route.company)} · ${id}`;
      setOption(ui.line, id, label);
    });
    if (choices.some((route) => routeId(route) === previous)) ui.line.value = previous;
  }

  function clearRouteWhenFilteredOut() {
    if (!activeRoute || filteredRoutes().some((route) => routeId(route) === routeId(activeRoute))) return;
    activeRoute = null;
    routeStops = [];
    ui.routeSummary.hidden = true;
    ui.track.hidden = true;
    ui.routeEmpty.hidden = false;
    resetSelect(ui.origin, '請先選擇路線');
    resetSelect(ui.destination, '請先選擇路線');
    ui.swap.disabled = true;
    renderSelectionSummary();
  }

  function stationMatchesQuery(station, query) {
    if (!query) return true;
    const route = routeForStation(station);
    const values = [station.name, ...(station.searchNames || []), station.company, station.line, station.pathId, station.lineIndex, route && route.line, route && route.company];
    return values.some((value) => asText(value).toLocaleLowerCase().includes(query));
  }

  function renderSearchResults() {
    const query = ui.search.value.trim().toLocaleLowerCase();
    const category = ui.category.value;
    const company = ui.company.value;
    const line = ui.line.value;
    const hasCriteria = !!query || !!company || !!line;
    const rows = hasCriteria ? stationRows.filter((station) => {
      const route = routeForStation(station);
      if (!route || (category !== 'all' && categoryFor(station.company, station.line) !== category)) return false;
      if (company && asText(station.company) !== company) return false;
      if (line && asText(station.pathId) !== line) return false;
      return stationMatchesQuery(station, query);
    }) : [];
    ui.results.replaceChildren();
    ui.count.textContent = hasCriteria ? `${rows.length.toLocaleString('zh-Hant')} 個站點身份` : '輸入站名開始搜尋';
    ui.resultsEmpty.hidden = rows.length > 0;
    ui.resultsEmpty.textContent = hasCriteria ? '沒有符合條件的站點。請調整站名或篩選條件。' : '輸入站名即可搜尋所有路線上的站點。';
    rows.slice(0, 100).forEach((station) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.setAttribute('role', 'listitem');
      button.setAttribute('aria-pressed', activeRoute && routeId(activeRoute) === asText(station.pathId) ? 'true' : 'false');
      const title = document.createElement('strong');
      title.textContent = asText(station.name) || '（未命名車站）';
      const detail = document.createElement('span');
      detail.textContent = `${asText(station.company)} · ${asText(station.line)} · ${asText(station.pathId)} · 線內第 ${asText(station.lineIndex)} 站`;
      button.append(title, detail);
      if (station.rideable !== true) {
        const warning = document.createElement('span');
        warning.className = 'not-rideable';
        warning.textContent = `提醒器資料標記 rideable:false${station.reason ? `（${station.reason}）` : ''}；定位可能不穩`;
        button.append(warning);
      }
      button.addEventListener('click', () => {
        const route = routeForStation(station);
        if (!route) return;
        ui.category.value = categoryFor(station.company, station.line);
        refreshCompanies();
        ui.company.value = asText(station.company);
        refreshLines();
        ui.line.value = routeId(route);
        renderSearchResults();
        selectRoute(route);
        renderSearchResults();
        if (station.rideable === true) {
          const stationIndex = Number(station.lineIndex);
          if (ui.origin.querySelector(`option[value="${CSS.escape(String(stationIndex))}"]`)) ui.origin.value = String(stationIndex);
          renderSelectionSummary();
        }
      });
      ui.results.append(button);
    });
    if (rows.length > 100) {
      const more = document.createElement('p');
      more.className = 'field-help';
      more.textContent = '只顯示前 100 筆；請加上路線、公司或更完整的站名縮小結果。';
      ui.results.append(more);
    }
  }

  function resetSelect(select, message) {
    select.replaceChildren();
    setOption(select, '', message, true);
    select.value = '';
  }

  function renderRouteDiagram(route) {
    activeRoute = route;
    routeStops = routeStations(route);
    ui.routeSummary.hidden = false;
    ui.routeCompany.textContent = asText(route.company);
    ui.routeName.textContent = asText(route.line);
    ui.routeEmpty.hidden = true;
    ui.track.hidden = false;
    ui.sequence.replaceChildren();
    routeStops.forEach((stop) => {
      const item = document.createElement('li');
      item.className = 'station-stop';
      const dot = document.createElement('span');
      dot.className = 'stop-dot';
      dot.setAttribute('aria-hidden', 'true');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = stop.name || '（未命名）';
      button.disabled = !stop.rideable;
      const stopStatus = stop.rideable ? '可套用至提醒器' : stop.identityStatus === 'missing' ? '缺少站點身份映射，不能套用' : '提醒器定位標記不穩，不能套用';
      button.title = stop.rideable ? `${stop.name}：選作起站` : `${stop.name}：${stopStatus}`;
      button.setAttribute('aria-label', `${stop.lineIndex + 1} ${stop.name}${stop.rideable ? '' : `，${stopStatus}`}`);
      button.addEventListener('click', () => chooseStop(stop.lineIndex, 'origin'));
      const index = document.createElement('span');
      index.className = 'stop-index';
      index.textContent = `${stop.lineIndex + 1} · ${stop.rideable ? '可選' : stop.identityStatus === 'missing' ? '缺少身份' : '定位需核對'}`;
      item.append(dot, button, index);
      ui.sequence.append(item);
    });
    populateJourneySelects();
  }

  function selectRoute(route) {
    ui.line.value = routeId(route);
    renderRouteDiagram(route);
    renderSelectionSummary();
  }

  function populateJourneySelects(originIndex = '', destinationIndex = '') {
    ui.origin.replaceChildren();
    ui.destination.replaceChildren();
    setOption(ui.origin, '', '選擇起站', true);
    setOption(ui.destination, '', '選擇目的站', true);
    routeStops.forEach((stop) => {
      const label = `${String(stop.lineIndex + 1).padStart(2, '0')} · ${stop.name}${stop.rideable ? '' : ' · 不可作一般候選'}`;
      setOption(ui.origin, String(stop.lineIndex), label, !stop.rideable);
      setOption(ui.destination, String(stop.lineIndex), label, !stop.rideable);
    });
    ui.origin.disabled = false;
    ui.destination.disabled = false;
    ui.origin.value = originIndex;
    ui.destination.value = destinationIndex;
    ui.swap.disabled = false;
    renderSelectionSummary();
  }

  function chooseStop(index, target) {
    const stop = routeStops.find((item) => item.lineIndex === Number(index));
    if (!stop || !stop.rideable) return;
    const field = target === 'origin' ? ui.origin : ui.destination;
    const other = target === 'origin' ? ui.destination : ui.origin;
    if (other.value === String(index)) other.value = '';
    field.value = String(index);
    renderSelectionSummary();
  }

  function selectedStop(select) {
    if (select.value === '') return null;
    return routeStops.find((stop) => stop.lineIndex === Number(select.value)) || null;
  }

  function stationIdentity(stop) {
    if (!stop || !stop.identity || stop.identity.rideable !== true) return null;
    return {
      id: identityId(stop.identity),
      name: stop.name,
      company: stop.company,
      line: stop.line,
      pathId: stop.pathId,
      lineIndex: stop.lineIndex,
    };
  }

  function renderSelectionSummary() {
    const origin = selectedStop(ui.origin);
    const destination = selectedStop(ui.destination);
    const validOrigin = origin && origin.rideable;
    const validDestination = destination && destination.rideable;
    const sameRoute = !!activeRoute && !!origin && !!destination && origin.pathId === destination.pathId;
    ui.transfer.hidden = sameRoute || !(origin && destination);
    ui.journey.replaceChildren();
    if (!origin && !destination) {
      const p = document.createElement('p');
      p.textContent = '選擇同一路線上的兩個可作一般候選站點後，這裡會顯示你的選擇。';
      ui.journey.append(p);
    } else {
      const p = document.createElement('p');
      if (validOrigin) {
        const strong = document.createElement('strong');
        strong.textContent = `起站：${origin.name}`;
        p.append(strong);
      } else p.append(document.createTextNode('起站：尚未選擇'));
      p.append(document.createElement('br'));
      if (validDestination) {
        const strong = document.createElement('strong');
        strong.textContent = `目的站：${destination.name}`;
        p.append(strong);
      } else p.append(document.createTextNode('目的站：尚未選擇'));
      if (activeRoute && (origin || destination)) {
        p.append(document.createElement('br'));
        const routeInfo = document.createElement('span');
        routeInfo.textContent = `營運公司：${asText(activeRoute.company)} · 路線：${asText(activeRoute.line)}`;
        p.append(routeInfo);
      }
      ui.journey.append(p);
    }
    const valid = sameRoute && validOrigin && validDestination && origin.lineIndex !== destination.lineIndex;
    ui.apply.disabled = !valid;
    ui.swap.disabled = !(validOrigin && validDestination);
    ui.applyStatus.textContent = valid ? '目的站會以此路線與站序身份儲存；票券可達性尚未核實。' : '請選擇同一路線上不同的起站與目的站。';
  }

  function applyDestination() {
    const origin = selectedStop(ui.origin);
    const destination = selectedStop(ui.destination);
    const originIdentity = stationIdentity(origin);
    const destinationIdentity = stationIdentity(destination);
    if (!originIdentity || !destinationIdentity || !activeRoute || origin.pathId !== destination.pathId || origin.lineIndex === destination.lineIndex) return;
    try {
      sessionStorage.setItem('railmap.destinationCandidate', JSON.stringify(destinationIdentity));
      window.location.assign('/?railmap_apply=1');
    } catch (error) {
      ui.applyStatus.textContent = '無法寫入此分頁的暫存資料，請檢查瀏覽器儲存權限後再試。';
    }
  }

  function loadData() {
    return Promise.all([
      fetch('../data/lines.json').then((response) => { if (!response.ok) throw new Error('lines.json 載入失敗'); return response.json(); }),
      fetch('../data/stations.json').then((response) => { if (!response.ok) throw new Error('stations.json 載入失敗'); return response.json(); }),
    ]).then(([lineData, stationData]) => {
      if (!Array.isArray(lineData) || !Array.isArray(stationData)) throw new Error('資料格式不是 JSON array');
      routes = lineData.filter((route) => route && Array.isArray(route.stations) && routeId(route));
      const identityRows = new Map();
      stationData.filter((station) => station && station.pathId != null && station.lineIndex != null && station.name != null)
        .map((station) => ({ ...station, pathId: asText(station.pathId), lineIndex: Number(station.lineIndex), company: asText(station.company), line: asText(station.line), name: asText(station.name) }))
        .filter((station) => Number.isFinite(station.lineIndex))
        .forEach((station) => {
          const key = [station.pathId, station.lineIndex, station.company, station.line].join('\u001f');
          const current = identityRows.get(key);
          if (!current) {
            identityRows.set(key, { ...station, searchNames: [station.name] });
            return;
          }
          if (!current.searchNames.includes(station.name)) current.searchNames.push(station.name);
          if (station.rideable === true && current.rideable !== true) {
            const searchNames = current.searchNames;
            identityRows.set(key, { ...station, searchNames });
          }
        });
      stationRows = [...identityRows.values()];
      stationRowsByPathIndex = new Map();
      stationRows.forEach((station) => {
        const key = `${station.pathId}\u001f${station.lineIndex}`;
        const matches = stationRowsByPathIndex.get(key) || [];
        matches.push(station);
        stationRowsByPathIndex.set(key, matches);
      });
      if (!routes.length) throw new Error('沒有可用路線資料');
      refreshCompanies();
      renderSearchResults();
      const applyCount = stationRows.filter((station) => station.rideable === true).length;
      const missingIdentityCount = routes.reduce((count, route) => count + routeStations(route).filter((stop) => stop.identityStatus === 'missing').length, 0);
      ui.status.textContent = `已載入 ${routes.length.toLocaleString('zh-Hant')} 條路線與 ${stationRows.length.toLocaleString('zh-Hant')} 筆站點身份；其中 ${applyCount.toLocaleString('zh-Hant')} 筆標記可套用至提醒器，${missingIdentityCount.toLocaleString('zh-Hant')} 個路線站序點缺少身份映射。rideable 標記只描述提醒器定位，不代表票券可達性。`;
      window.RailMapPhoto?.init({
        routes,
        onSelectRoute: (route) => {
          ui.category.value = categoryFor(route.company, route.line);
          refreshCompanies();
          ui.company.value = asText(route.company);
          refreshLines();
          ui.line.value = routeId(route);
          renderSearchResults();
          selectRoute(route);
          renderSearchResults();
          document.querySelector('.route-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
      });
    });
  }

  ui.category.addEventListener('change', () => { refreshCompanies(); clearRouteWhenFilteredOut(); renderSearchResults(); });
  ui.company.addEventListener('change', () => { refreshLines(); clearRouteWhenFilteredOut(); renderSearchResults(); });
  ui.line.addEventListener('change', () => {
    renderSearchResults();
    const route = routeById(ui.line.value);
    if (route) selectRoute(route);
    else {
      activeRoute = null;
      routeStops = [];
      ui.routeSummary.hidden = true;
      ui.track.hidden = true;
      ui.routeEmpty.hidden = false;
      resetSelect(ui.origin, '請先選擇路線');
      resetSelect(ui.destination, '請先選擇路線');
      ui.swap.disabled = true;
      renderSelectionSummary();
    }
  });
  ui.search.addEventListener('input', renderSearchResults);
  ui.origin.addEventListener('change', renderSelectionSummary);
  ui.destination.addEventListener('change', renderSelectionSummary);
  ui.swap.addEventListener('click', () => {
    const from = ui.origin.value;
    ui.origin.value = ui.destination.value;
    ui.destination.value = from;
    renderSelectionSummary();
  });
  ui.apply.addEventListener('click', applyDestination);

  loadData().catch((error) => {
    ui.status.textContent = `路線資料載入失敗：${asText(error && error.message)}。請確認此頁可讀取 /data/lines.json 與 /data/stations.json。`;
    ui.count.textContent = '資料未載入';
  });
})();
