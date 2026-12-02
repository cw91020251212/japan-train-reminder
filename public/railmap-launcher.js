(() => {
  const selector = 'input[data-destination-input="on"]';
  let applyingMapCandidate = false;
  let lockedCandidate = null;

  const candidateLabel = (candidate) => `${candidate.company} · ${candidate.line} · ${candidate.name}`;

  function filterCandidates() {
    if (!lockedCandidate) return;
    const buttons = [...document.querySelectorAll('.results > button.result')];
    const matches = buttons.map((button) => {
      const title = button.firstChild?.textContent?.trim() || '';
      const details = button.querySelector('small')?.textContent?.trim() || '';
      const expectedDetails = `${lockedCandidate.company} · ${lockedCandidate.line}`;
      return title === String(lockedCandidate.name)
        && (details === expectedDetails || details.startsWith(`${expectedDetails} ·`));
    });
    const exactCount = matches.filter(Boolean).length;
    buttons.forEach((button, index) => {
      const uniqueMatch = exactCount === 1 && matches[index];
      button.style.display = uniqueMatch ? '' : 'none';
      button.setAttribute('aria-hidden', uniqueMatch ? 'false' : 'true');
    });
    const note = document.getElementById('railmap-candidate-note');
    if (note) {
      const text = exactCount === 1
        ? `路線圖已鎖定：${candidateLabel(lockedCandidate)}。下方只顯示唯一名稱、公司及路線相符的候選，請自行確認。此篩選不證明你的車票可到達。`
        : exactCount > 1
          ? `原站出現多個相同名稱／公司／路線候選，無法唯一比對；為免誤選已全部隱藏，請返回路線圖重新選站。`
          : `找不到與路線圖完全相符的原站候選；請勿選其他同名項目，返回路線圖重新選站。車票可達性尚未核實。`;
      if (note.textContent !== text) note.textContent = text;
    }
  }

  function run() {
    const input = document.querySelector(selector);
    if (input && lockedCandidate && !applyingMapCandidate && input.value.trim() !== String(lockedCandidate.name)) {
      lockedCandidate = null;
      document.querySelectorAll('.results > button.result').forEach((button) => {
        button.style.display = '';
        button.removeAttribute('aria-hidden');
      });
      document.getElementById('railmap-candidate-note')?.remove();
    }
    if (input && !document.getElementById('railmap-launcher')) {
      const link = document.createElement('a');
      link.id = 'railmap-launcher';
      link.href = '/route-map/index.html';
      link.textContent = '用路線圖揀站 →';
      link.setAttribute('aria-label', '開啟路線圖選擇起站與目的站');
      link.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:42px;margin:10px 0 4px;padding:10px 14px;border:1px solid #94a3b8;border-radius:12px;background:#f0fdfa;color:#0f766e;font:600 14px/1.3 system-ui,sans-serif;text-decoration:none;box-sizing:border-box;';
      input.closest('label')?.insertAdjacentElement('afterend', link);
    }
    const launcher = document.getElementById('railmap-launcher');
    if (input && launcher && !document.getElementById('railmap-general-note')) {
      const note = document.createElement('p');
      note.id = 'railmap-general-note';
      note.textContent = '同名站請按營運公司／路線核對；只用站名搜尋不會證明你的車票可到達。';
      note.style.cssText = 'margin:4px 0 10px;color:#6b4d35;font:500 12px/1.5 system-ui,sans-serif';
      launcher.insertAdjacentElement('afterend', note);
    }

    const params = new URLSearchParams(window.location.search);
    if (input && params.get('railmap_apply') === '1') {
      const raw = sessionStorage.getItem('railmap.destinationCandidate');
      if (raw) {
        let candidate;
        try { candidate = JSON.parse(raw); } catch { candidate = null; }
        if (input && candidate?.name && candidate?.company && candidate?.line) {
          lockedCandidate = candidate;
          applyingMapCandidate = true;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(input, String(candidate.name));
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          applyingMapCandidate = false;
          sessionStorage.removeItem('railmap.destinationCandidate');
          const note = document.createElement('p');
          note.id = 'railmap-candidate-note';
          note.style.cssText = 'margin:8px 0;color:#8c431f;font:600 13px/1.5 system-ui,sans-serif';
          note.textContent = `路線圖已選：${candidateLabel(candidate)}。正在比對原站候選；票券可達性尚未核實。`;
          input.closest('label')?.insertAdjacentElement('afterend', note);
          filterCandidates();
        }
      }
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (input && !input.dataset.railmapInputListener) {
      input.dataset.railmapInputListener = '1';
      input.addEventListener('input', () => {
        if (applyingMapCandidate || !lockedCandidate) return;
        if (input.value.trim() !== String(lockedCandidate.name)) {
          lockedCandidate = null;
          document.querySelectorAll('.results > button.result').forEach((button) => {
            button.style.display = '';
            button.removeAttribute('aria-hidden');
          });
          const note = document.getElementById('railmap-candidate-note');
          if (note) note.textContent = '你已更改站名，路線圖身份限制已解除；請重新使用路線圖揀站以保留路線身份。票券可達性未核實。';
        }
      });
    }
    filterCandidates();
  }

  run();
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('pageshow', run);
})();
