"use client";

import { useMemo, useRef, useState } from "react";
import { getHkStop, HK_LINES, planHkRoute, stopsOnLine, type HkLeg } from "../lib/hk-mtr";

const LEAD = 2;

type Pick = { lineId: string; index: number | null };

function playAlert() {
  try {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const start = context.currentTime;
    for (let i = 0; i < 3; i++) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      oscillator.connect(gain);
      gain.connect(context.destination);
      gain.gain.setValueAtTime(0.0001, start + i * 0.26);
      gain.gain.exponentialRampToValueAtTime(0.2, start + i * 0.26 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.26 + 0.2);
      oscillator.start(start + i * 0.26);
      oscillator.stop(start + i * 0.26 + 0.22);
    }
    window.setTimeout(() => void context.close(), 1200);
  } catch {
    // Sound is an enhancement; keep the on-screen reminder available if audio is blocked.
  }
}

function announce(text: string) {
  playAlert();
  if (document.visibilityState === "visible" && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("終點前提醒", { body: text }); } catch { /* Keep the in-page reminder if browser notifications fail. */ }
  }
}

function StationPicker({ label, pick, onPick }: { label: string; pick: Pick | null; onPick: (value: Pick | null) => void }) {
  const line = HK_LINES.find((item) => item.id === pick?.lineId) ?? null;
  const stopValue = pick?.index !== null && pick ? String(pick.index) : "";
  return (
    <div className="hk-picker">
      <label className="field">
        {label}路線
        <select value={line?.id ?? ""} onChange={(event) => onPick(event.target.value ? { lineId: event.target.value, index: null } : null)}>
          <option value="">選擇路線</option>
          {HK_LINES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="field">
        {label}站
        <select value={stopValue} disabled={!line} onChange={(event) => onPick(line && event.target.value !== "" ? { lineId: line.id, index: Number(event.target.value) } : (line ? { lineId: line.id, index: null } : null))}>
          <option value="">選擇車站</option>
          {line && stopsOnLine(line).map((stop) => <option key={stop.id} value={stop.index}>{stop.name}</option>)}
        </select>
      </label>
    </div>
  );
}

function routeSummary(legs: HkLeg[]): string {
  return legs.slice(0, -1).map((leg) => leg.stops.at(-1)?.name ?? "").filter(Boolean).join(" → ");
}

export default function HkTripApp() {
  const [fromPick, setFromPick] = useState<Pick | null>(null);
  const [destinationPick, setDestinationPick] = useState<Pick | null>(null);
  const [active, setActive] = useState(false);
  const [legIndex, setLegIndex] = useState(0);
  const [viewLeg, setViewLeg] = useState(0);
  const [stationIndex, setStationIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [finished, setFinished] = useState(false);
  const alertedLegs = useRef(new Set<number>());
  const alertText = useRef<string | null>(null);

  const from = fromPick?.index !== null && fromPick ? getHkStop(fromPick.lineId, fromPick.index) : null;
  const destination = destinationPick?.index !== null && destinationPick ? getHkStop(destinationPick.lineId, destinationPick.index) : null;
  const legs = useMemo(() => from && destination ? planHkRoute(from, destination) : null, [from, destination]);
  const currentLeg = active && legs ? legs[legIndex] : null;
  const viewedLeg = active && legs ? legs[viewLeg] : null;
  const viewingCurrent = Boolean(viewedLeg && viewLeg === legIndex);
  const currentStop = currentLeg?.stops[stationIndex] ?? null;
  const awaitingTransfer = Boolean(currentLeg?.role === "transfer" && stationIndex === currentLeg.stops.length - 1);
  const twoAhead = Boolean(currentLeg && currentLeg.stops.length - 1 - stationIndex >= LEAD);

  function reset() {
    setFromPick(null);
    setDestinationPick(null);
    setActive(false);
    setLegIndex(0);
    setViewLeg(0);
    setStationIndex(0);
    setMessage("");
    setFinished(false);
    alertedLegs.current.clear();
    alertText.current = null;
  }

  function start() {
    if (!legs || legs.length === 0) return;
    let initialLeg = 0;
    while (initialLeg < legs.length - 1 && legs[initialLeg].stops.length === 1) initialLeg++;
    setActive(true);
    setFinished(false);
    setLegIndex(initialLeg);
    setViewLeg(initialLeg);
    setStationIndex(0);
    setMessage("行程開始。每到一站，點下一站繼續。請保持畫面在前景。");
    alertedLegs.current.clear();
    alertText.current = null;
    const first = legs[initialLeg];
    if (first.stops.length - 1 === LEAD) {
      const text = `進入${first.stops[0].name}。${first.role === "transfer" ? "轉車" : "目的地"}${first.stops.at(-1)?.name}還有 ${LEAD} 站：${first.stops.slice(1).map((stop) => stop.name).join("、")}。`;
      alertedLegs.current.add(initialLeg);
      alertText.current = text;
      setMessage(text);
      announce(text);
    }
  }

  function advance(nextIndex: number) {
    if (!currentLeg || !legs || nextIndex !== stationIndex + 1) return;
    if (document.visibilityState !== "visible") {
      setMessage("請先返回並保持畫面在前景，再點下一站。");
      return;
    }
    setStationIndex(nextIndex);
    const targetIndex = currentLeg.stops.length - 1;
    const triggerIndex = targetIndex - LEAD;
    if (triggerIndex >= 0 && nextIndex === triggerIndex && !alertedLegs.current.has(legIndex)) {
      const targetName = currentLeg.stops[targetIndex].name;
      const text = `進入${currentLeg.stops[nextIndex].name}。${currentLeg.role === "transfer" ? "轉車" : "目的地"}${targetName}還有 ${LEAD} 站：${currentLeg.stops.slice(nextIndex + 1).map((stop) => stop.name).join("、")}。`;
      alertedLegs.current.add(legIndex);
      alertText.current = text;
      setMessage(text);
      announce(text);
    } else if (nextIndex === targetIndex && currentLeg.role === "transfer" && legIndex + 1 < legs.length) {
      alertText.current = null;
      let nextLegIndex = legIndex + 1;
      while (nextLegIndex < legs.length - 1 && legs[nextLegIndex].stops.length === 1) nextLegIndex++;
      const nextLeg = legs[nextLegIndex];
      const transferName = currentLeg.stops[targetIndex].name;
      if (nextLegIndex === legs.length - 1 && nextLeg.stops.length === 1) {
        setActive(false);
        setFinished(true);
        setMessage(`已到目的站「${nextLeg.stops[0].name}」。行程完成。`);
        return;
      }
      setLegIndex(nextLegIndex);
      setViewLeg(nextLegIndex);
      setStationIndex(0);
      const transferMessage = `已到${transferName}。請轉乘${nextLeg.line.name}，然後繼續逐站點站。`;
      setMessage(transferMessage);
      if (nextLeg.stops.length - 1 === LEAD && !alertedLegs.current.has(nextLegIndex)) {
        const text = `進入${nextLeg.stops[0].name}。目的地${nextLeg.stops.at(-1)?.name}還有 ${LEAD} 站：${nextLeg.stops.slice(1).map((stop) => stop.name).join("、")}。`;
        alertedLegs.current.add(nextLegIndex);
        alertText.current = text;
        setMessage(text);
        announce(text);
      }
    } else if (nextIndex === targetIndex) {
      alertText.current = null;
      setActive(false);
      setFinished(true);
      setMessage(`已到目的站「${currentLeg.stops[targetIndex].name}」。行程完成。`);
    } else {
      setMessage(alertText.current ?? `已到${currentLeg.stops[nextIndex].name}。`);
    }
  }

  const activeStations = currentLeg?.stops ?? [];
  const sameStation = Boolean(from && destination && from.name === destination.name);
  const noRoute = Boolean(from && destination && !legs);

  return (
    <main className="app hk-app">
      <header className="top">
        <p className="kicker">香港港鐵 · 手動點站</p>
        <div className="top-heading">
          <h1>終點前提醒</h1>
          <button type="button" className="top-reset" onClick={reset}>重設</button>
        </div>
        <p>選你現在的站和目的站。每到一站點一下，提前 2 站提醒。</p>
      </header>

      {!active && !finished && <section className="panel hk-setup" aria-label="設定行程">
        <StationPicker label="現在" pick={fromPick} onPick={(pick) => { setFromPick(pick); setMessage(""); }} />
        <StationPicker label="目的" pick={destinationPick} onPick={(pick) => { setDestinationPick(pick); setMessage(""); }} />
        {from && destination && legs && <div className="hk-route-card" aria-live="polite">
          <p className="hk-route-heading">建議路線</p>
          <p className="hk-route-title">{from.name} → {destination.name}</p>
          {legs.map((leg, index) => <p key={`${leg.line.id}-${index}`} className="hk-route-leg">
            <span>{index === 0 ? "乘搭" : `在${legs[index - 1].stops.at(-1)?.name}轉乘`}</span>
            <strong>{leg.line.name}</strong>
            <span>至 {leg.stops.at(-1)?.name}</span>
          </p>)}
          {legs.length > 1 && <p className="hk-transfer-note">轉車站：{routeSummary(legs)}</p>}
          {sameStation && <p className="hk-inline-note">你已選擇目前所在的目的站，不需要提醒。</p>}
          {legs.some((leg) => leg.stops.length - 1 < LEAD) && <p className="hk-inline-note">部分路段不足 2 站，該段不會有提前提醒。</p>}
        </div>}
        {noRoute && <p className="hk-inline-note" role="status">所選路線在最多兩次轉車內沒有可用路徑。</p>}
        {message && <p className="hk-inline-note" role="status">{message}</p>}
        <div className="actions">
          <button type="button" className="action primary" disabled={!legs || sameStation} onClick={start}>開始手動行程</button>
        </div>
        <p className="note tight">港鐵沒有列車位置。行程不使用定位；提醒只會在畫面開啟且位於前景時發出。</p>
      </section>}

      {active && legs && viewedLeg && <section className="ride hk-ride" aria-live="polite">
        <div className="ride-toolbar">
          <div className="ride-toolbar-copy">
            <strong>行程進行中</strong>
            <span>現在：第 {legIndex + 1}/{legs.length} 段</span>
          </div>
          <button type="button" className="ride-reset" onClick={() => { setActive(false); setMessage("行程已停止。"); }}>停止</button>
        </div>

        <div className="hk-leg-switcher" role="group" aria-label="行程分段">
          {legs.map((leg, index) => {
            const endName = leg.stops.at(-1)?.name ?? "";
            return <button type="button" key={`${leg.line.id}-${index}`} className={index === viewLeg ? "active" : ""} aria-pressed={index === viewLeg} aria-label={`第 ${index + 1} 段，共 ${legs.length} 段，${leg.line.name}，往${endName}`} onClick={() => setViewLeg(index)}>
              <strong>{index + 1}/{legs.length}</strong>
              <span>{leg.line.name}</span>
              <em>{index === legIndex ? "現在" : `往 ${endName}`}</em>
            </button>;
          })}
        </div>

        {!viewingCurrent && <div className="hk-preview-note" role="status">
          <p>預覽第 {viewLeg + 1}/{legs.length} 段；目前行程仍在第 {legIndex + 1}/{legs.length} 段，進度未受影響。</p>
          <button type="button" onClick={() => setViewLeg(legIndex)}>返回目前路段</button>
        </div>}

        {viewingCurrent && currentLeg ? <>
          <p className="ride-kicker">{currentLeg.role === "transfer" ? "下一個轉車站" : "目的站"}</p>
          <p className="ride-next">{currentLeg.stops.at(-1)?.name}</p>
          <p className="ride-remain">目前：{currentStop?.name ?? "—"}　·　剩餘 {Math.max(0, currentLeg.stops.length - 1 - stationIndex)} 站</p>
          <p className="ride-source">乘搭 {currentLeg.line.name}。每到一站，點下方下一站。</p>
          {!twoAhead && !awaitingTransfer && <p className="ride-alert">這段不足 2 站，不能在目標前兩站提醒。</p>}
          {message && <p className="hk-message" role="status">{message}</p>}
          <ol className="hk-trip-stops">
            {activeStations.map((stop, index) => <li key={`${stop.id}-${index}`} className={index === stationIndex ? "here" : index < stationIndex ? "passed" : ""} aria-current={index === stationIndex ? "step" : undefined}>
              <span className="hk-stop-track" aria-hidden="true"><span className="hk-stop-dot" /></span>
              <span className="hk-stop-name">{stop.name}</span>
              <span className="hk-stop-meta">
                {index === stationIndex ? <strong>現在</strong> : index === activeStations.length - 1 ? <strong>{currentLeg.role === "transfer" ? "轉車" : "目的地"}</strong> : index === activeStations.length - 1 - LEAD ? <strong>前 2 站</strong> : null}
                {index === stationIndex + 1 && <button type="button" onClick={() => advance(index)}>到達</button>}
              </span>
            </li>)}
          </ol>
        </> : <>
          <p className="ride-kicker">第 {viewLeg + 1}/{legs.length} 段 · 預覽</p>
          <p className="ride-next">{viewedLeg.stops.at(-1)?.name}</p>
          <p className="ride-remain">{viewedLeg.stops[0]?.name} → {viewedLeg.stops.at(-1)?.name}　·　共 {viewedLeg.stops.length} 站</p>
          <p className="ride-source">乘搭 {viewedLeg.line.name}。以下是整段車站，不會改動目前行程。</p>
          <ol className="hk-trip-stops hk-preview-stops">
            {viewedLeg.stops.map((stop, index) => <li key={`${stop.id}-${index}`} className={index === 0 ? "start" : index === viewedLeg.stops.length - 1 ? "end" : ""}>
              <span className="hk-stop-track" aria-hidden="true"><span className="hk-stop-dot" /></span>
              <span className="hk-stop-name">{stop.name}</span>
              <span className="hk-stop-meta">{index === 0 ? <strong>上車</strong> : index === viewedLeg.stops.length - 1 ? <strong>{viewedLeg.role === "transfer" ? "轉車" : "目的地"}</strong> : null}</span>
            </li>)}
          </ol>
        </>}
      </section>}

      {finished && <section className="panel hk-finished" role="status">
        <p className="hk-route-heading">行程完成</p>
        <p className="confirm-name">{destination?.name ?? "目的站"}</p>
        <p>{message}</p>
        <button type="button" className="secondary" onClick={reset}>重新設定</button>
      </section>}

      <footer className="hk-footer">
        <details><summary>資料來源</summary><p>港鐵公開路線及車站資料：<a href="https://opendata.mtr.com.hk/data/mtr_lines_and_stations.csv" target="_blank" rel="noreferrer">港鐵開放數據 CSV</a>。本介面內嵌站序，需更新程式才能同步資料。</p></details>
      </footer>
    </main>
  );
}
