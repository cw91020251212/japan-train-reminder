(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const ui = {
    cameraButton: byId('photo-camera-button'),
    libraryButton: byId('photo-library-button'),
    cameraInput: byId('photo-camera-input'),
    libraryInput: byId('photo-library-input'),
    status: byId('photo-status'),
    results: byId('photo-results'),
    rawDetails: byId('photo-raw-details'),
    rawText: byId('photo-raw-text'),
  };

  let routes = [];
  let onSelectRoute = () => {};
  let busy = false;
  let workerPromise = null;

  const asText = (value) => value == null ? '' : String(value);
  const normalize = (value) => asText(value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s\p{P}\p{Z}]/gu, '')
    .replace(/駅/g, '');

  function setStatus(message) {
    ui.status.textContent = message;
  }

  function loadTesseract() {
    if (window.Tesseract?.createWorker) return Promise.resolve(window.Tesseract);
    if (workerPromise) return workerPromise;
    workerPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/tesseract/tesseract.min.js';
      script.async = true;
      script.onload = () => window.Tesseract?.createWorker
        ? resolve(window.Tesseract)
        : reject(new Error('Tesseract 程式庫未能啟動'));
      script.onerror = () => reject(new Error('無法載入本機 OCR 程式庫'));
      document.head.append(script);
    }).catch((error) => {
      workerPromise = null;
      throw error;
    });
    return workerPromise;
  }

  function matchRoutes(rawText) {
    const text = normalize(rawText);
    if (!text) return [];
    const candidates = [];
    for (const route of routes) {
      const lineName = asText(route.line);
      const company = asText(route.company);
      const lineTerms = [...new Set([lineName, lineName.replace(/(?:線|ライン|line)$/i, '')])]
        .map(normalize)
        .filter((term) => term.length >= 2);
      const lineHits = lineTerms.filter((term) => text.includes(term));
      const companyTerm = normalize(company);
      const companyHit = companyTerm.length >= 3 && text.includes(companyTerm);
      const stationHits = [];
      const seen = new Set();
      (route.stations || []).forEach((station, index) => {
        const name = asText(station?.name);
        const term = normalize(name);
        const key = `${index}\u001f${name}`;
        if (term.length >= 2 && text.includes(term) && !seen.has(key)) {
          seen.add(key);
          stationHits.push({ name, index });
        }
      });
      if (!lineHits.length && !stationHits.length) continue;
      candidates.push({
        route,
        lineMatched: lineHits.length > 0,
        companyMatched: companyHit,
        stationHits,
        score: lineHits.length * 8 + stationHits.length * 3 + (companyHit ? 1 : 0),
      });
    }
    return candidates.sort((a, b) => b.score - a.score || asText(a.route.line).localeCompare(asText(b.route.line), 'ja'));
  }

  function renderCandidates(matches, confidence) {
    ui.results.replaceChildren();
    if (!matches.length) {
      setStatus(`辨識信心約 ${confidence}%。未找到可確認的路線或站名；請改用上方文字搜尋／公司與路線篩選。`);
      return;
    }
    if (confidence < 45) {
      setStatus(`辨識信心約 ${confidence}%，過低而不提供可選路線候選。請重新拍攝，或改用上方文字搜尋／公司與路線篩選。`);
      return;
    }
    const visible = matches.slice(0, 60);
    visible.forEach((match) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'photo-result';
      button.setAttribute('role', 'listitem');
      const title = document.createElement('strong');
      title.textContent = `${asText(match.route.line) || '未命名路線'} · ${asText(match.route.company)}`;
      const details = document.createElement('span');
      const cues = [];
      if (match.lineMatched) cues.push('照片文字與路線名相符');
      if (match.companyMatched) cues.push('照片文字與公司名相符');
      if (match.stationHits.length) cues.push(`站名候選：${match.stationHits.map((station) => station.name).join('、')}`);
      details.textContent = cues.join('；');
      button.append(title, details);
      button.addEventListener('click', () => {
        onSelectRoute(match.route);
        setStatus(`已載入候選「${asText(match.route.line)} · ${asText(match.route.company)}」。請親自核對照片、再手動選起站與目的站；票券可達性仍未核實。`);
      });
      ui.results.append(button);
    });
    const limitNote = matches.length > visible.length ? `只顯示排序較前的 ${visible.length} 個候選，請以公司、路線及站名手動核實。` : '';
    setStatus(`辨識信心約 ${confidence}%；找到 ${matches.length} 條路線候選。點選候選只會開啟路線圖，不會自動選站。${limitNote}`);
  }

  async function recognize(file) {
    if (!file || busy) return;
    if (!file.type.startsWith('image/')) {
      setStatus('請選擇圖片檔。');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setStatus('相片超過 20 MB，為免手機記憶體不足，請先縮小圖片再試。');
      return;
    }
    busy = true;
    ui.cameraButton.disabled = true;
    ui.libraryButton.disabled = true;
    ui.results.replaceChildren();
    ui.rawDetails.hidden = true;
    setStatus('正在此裝置辨識日文路線圖；相片不會上傳或保存。首次載入辨識程式和日文模型可能要等一會。');
    let worker;
    try {
      const tesseract = await loadTesseract();
      worker = await tesseract.createWorker('jpn', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract/tesseract-core-simd-lstm.wasm.js',
        langPath: '/tessdata',
        gzip: true,
        cacheMethod: 'none',
      });
      if (tesseract.PSM?.SPARSE_TEXT) {
        await worker.setParameters({
          tessedit_pageseg_mode: tesseract.PSM.SPARSE_TEXT,
          user_defined_dpi: '300',
        });
      }
      const result = await worker.recognize(file);
      const text = result?.data?.text || '';
      const confidence = Math.max(0, Math.min(100, Math.round(Number(result?.data?.confidence) || 0)));
      ui.rawText.textContent = text || '沒有讀到文字。';
      ui.rawDetails.hidden = false;
      renderCandidates(matchRoutes(text), confidence);
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知錯誤';
      setStatus(`照片辨識未能完成（${message}）。相片沒有上傳；請改用文字搜尋或公司／路線篩選。`);
    } finally {
      if (worker) {
        try { await worker.terminate(); } catch { /* The worker may already have stopped. */ }
      }
      busy = false;
      ui.cameraButton.disabled = false;
      ui.libraryButton.disabled = false;
      if (ui.cameraInput) ui.cameraInput.value = '';
      if (ui.libraryInput) ui.libraryInput.value = '';
    }
  }

  function init(options) {
    routes = Array.isArray(options?.routes) ? options.routes : [];
    onSelectRoute = typeof options?.onSelectRoute === 'function' ? options.onSelectRoute : () => {};
    if (!ui.cameraButton || !ui.libraryButton || !ui.cameraInput || !ui.libraryInput) return;
    ui.cameraButton.addEventListener('click', () => ui.cameraInput.click());
    ui.libraryButton.addEventListener('click', () => ui.libraryInput.click());
    ui.cameraInput.addEventListener('change', () => void recognize(ui.cameraInput.files?.[0]));
    ui.libraryInput.addEventListener('change', () => void recognize(ui.libraryInput.files?.[0]));
  }

  window.RailMapPhoto = { init };
})();
