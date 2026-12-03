"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildTicketJourney, proposeTicketJourneys, type TicketJourney } from "../lib/journey";
import { getDestinationChoices } from "../lib/destination-choices";
import type { OcrMatch } from "../lib/ocr-match";

export type TicketStartKind = "gps" | "manual" | "demo";

export default function TicketJourneyPanel({ ticket, destination, originIds, destinationIds, source = "ticket", onDestinationChange, onChooseOrigin, onChooseDestination, onStart, onDiscard }: {
  ticket: OcrMatch;
  destination: string;
  originIds?: readonly string[];
  destinationIds?: readonly string[];
  source?: "ticket" | "map";
  onDestinationChange: (destination: string) => void;
  onChooseOrigin?: () => void;
  onChooseDestination?: () => void;
  onStart: (journey: TicketJourney, kind: TicketStartKind) => void;
  onDiscard: () => void;
}) {
  const [origin, setOrigin] = useState("");
  const [destinationSearch, setDestinationSearch] = useState("");
  const [showOther, setShowOther] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [allStops, setAllStops] = useState(false);
  const [customStops, setCustomStops] = useState<string[]>([]);
  const [customConfirmed, setCustomConfirmed] = useState(false);
  const [warningAccepted, setWarningAccepted] = useState(false);
  const [startAttempted, setStartAttempted] = useState(false);
  const startFeedbackRef = useRef<HTMLDivElement>(null);
  const destinationChanged = !!ticket.arrivalStation && destination.trim() !== ticket.arrivalStation;
  useEffect(() => {
    setChoice(null);
    setAllStops(false);
    setCustomStops([]);
    setCustomConfirmed(false);
    setWarningAccepted(false);
    setStartAttempted(false);
  }, [destination, destinationIds, originIds]);
  const proposal = useMemo(() => proposeTicketJourneys(
    { ...ticket, departureStation: ticket.departureStation ?? (origin.trim() || null), trainName: destinationChanged ? null : ticket.trainName },
    destination,
    { originIds, destinationIds },
  ), [ticket, destination, origin, destinationChanged, originIds, destinationIds]);
  const option = proposal.options.find((item) => item.key === choice) ?? (proposal.options.length === 1 ? proposal.options[0] : null);
  useEffect(() => {
    setAllStops(false);
    setCustomStops([]);
    setCustomConfirmed(false);
    setWarningAccepted(false);
  }, [option?.key]);
  const names = option?.baseLine.stations.map((station) => station.name) ?? [];
  const selectedNames = names.filter((name, index) => index === 0 || index === names.length - 1 || customStops.includes(name));
  const journey = option ? buildTicketJourney(option, customConfirmed
    ? { stopNames: selectedNames }
    : { allStops }) : null;
  const gpsReady = journey && journey.startMode !== "blocked" && (journey.startMode !== "warn" || warningAccepted);
  const reasonText = proposal.reason === "need-origin" ? "還欠上車站，補這一項即可。"
    : proposal.reason === "need-destination" ? `已保留上車站${proposal.originName ? `「${proposal.originName}」` : ""}。請在下方補你要落車的站，票價不會決定目的站。`
    : proposal.reason === "same-station" ? "起站與目的站相同，請核對這趟要去的站。"
    : proposal.reason === "service-does-not-stop" ? "票面列車種類與目的站停站不吻合，請核對車次或落車站，不能當作直達。"
    : proposal.reason === "coverage-unavailable" ? "現有資料未能接成連續路段，不代表沒有直達車。可更改起／落車站，或保留落車站改用一般／轉乘設定。"
    : null;
  const nextStep = !option ? proposal.options.length > 1 ? "下一步：選你乘坐的路段" : "下一步：補齊或更改行程"
    : !journey ? option.officialStops || allStops || customConfirmed ? "請更改落車站或重新核對停站" : "下一步：核對這班車的停站"
    : journey.startMode === "blocked" ? "設定完成：請用手動報站"
    : journey.startMode === "warn" && !warningAccepted ? "請先核對下方 GPS 平行線提示，或用手動報站" : "設定完成：上車後開始提醒";
  const startProblem = reasonText ?? (!option ? "請先選你正在乘坐的路段。"
    : !journey ? allStops || customConfirmed || option.officialStops ? "停站不足兩站，請更改落車站或重新核對停站。" : "請先核對這班車的停站，才能決定在哪一站提醒。"
    : journey.startMode === "blocked" ? "這段不支援 GPS，請用手動報站。" : "請先核對 GPS 平行線提示，或改用手動報站。");
  function requestStart() {
    if (gpsReady && journey) { onStart(journey, "gps"); return; }
    setStartAttempted(true);
    window.requestAnimationFrame(() => {
      startFeedbackRef.current?.scrollIntoView({ block: "center" });
      startFeedbackRef.current?.focus({ preventScroll: true });
    });
  }
  function completeNextStep() {
    if (journey?.startMode === "blocked") { onStart(journey, "manual"); return; }
    if (!journey && option && (allStops || customConfirmed || option.officialStops)) {
      onChooseDestination?.();
      return;
    }
    const section = startFeedbackRef.current?.closest("section");
    const required = section?.querySelector<HTMLElement>("[data-journey-required]");
    if (required) {
      required.scrollIntoView({ block: "center" });
      required.querySelector<HTMLElement>("input:not(:disabled), button")?.focus({ preventScroll: true });
    } else if (proposal.reason === "need-origin" && onChooseOrigin) onChooseOrigin();
    else if (onChooseDestination) onChooseDestination();
  }

  return (
    <section className="panel ticket-journey" data-ticket-journey="on">
      <p className="photo-label">{source === "map" ? "地圖行程" : "車票行程"}</p>
      <h2 className="journey-stations" data-journey-stations="on">
        <span className="journey-station">
          <span className="journey-station-label">上車站</span>
          <strong className={`journey-station-name${ticket.departureStation ? "" : " missing"}`}>{ticket.departureStation ?? "未讀到"}</strong>
        </span>
        <span className="journey-station-arrow" aria-hidden="true">→</span>
        <span className="journey-station">
          <span className="journey-station-label">落車站</span>
          <strong className={`journey-station-name${destination ? "" : " missing"}`}>{destination || "未選"}</strong>
        </span>
      </h2>
      {ticket.departureStation && ticket.ticketKind === "fare-zone" && <p className="note tight">只需補缺少的落車站。</p>}
      {!ticket.departureStation && <label className="field">上車站<input value={origin} placeholder="補上未讀到的上車站" onChange={(event) => setOrigin(event.target.value)} /></label>}
      <p className="journey-next" data-journey-next="on" role="status">{nextStep}</p>
      <div className="actions tight">
        {onChooseOrigin && (source === "map" || !ticket.departureStation) && <button className="secondary" type="button" data-map-choose-origin="on" onClick={onChooseOrigin}>{ticket.departureStation ? "更改上車站" : "在地圖揀上車站"}</button>}
        {onChooseDestination && <button className="secondary" type="button" onClick={onChooseDestination}>{destination ? "在地圖更改落車站" : "在地圖揀落車站"}</button>}
      </div>
      {!option && ticket.trainName && <p className="note tight">{ticket.trainName}{destinationChanged ? "（目的站已改，不能當作新行程列車）" : ""}</p>}
      {reasonText && <p className="note tight" data-journey-reason={proposal.reason}>{reasonText}</p>}
      {proposal.options.length > 1 && (
        <div className="actions" data-journey-required={!option ? "route" : undefined}>
          <p className="note tight">起／到站有多條共同路線，只需選你現在坐的一條。</p>
        {proposal.options.map((item) => <button className={choice === item.key ? "result active" : "result"} key={item.key} type="button" onClick={() => setChoice(item.key)}>
            {item.origin.name} → {item.destination.name}<small>{item.origin.company} · {item.origin.line}</small>
          </button>)}
        </div>
      )}
      {ticket.departureStation && !destinationIds && <>
        <label className="field destination-search">搜尋下車站<input data-destination-search="on" type="search" value={destinationSearch} onChange={(event) => setDestinationSearch(event.target.value)} placeholder="輸入站名" /></label>
        {(() => {
          const choices = getDestinationChoices(ticket.departureStation, destinationSearch, showOther, destination);
          const selectable = new Set([...choices.common, ...choices.other]);
          return <>
            <label className="field destination-select">選擇下車站
              <select data-destination-choice="on" value={choices.selected ?? (destination && !selectable.has(destination) ? destination : "")} onChange={(event) => onDestinationChange(event.target.value)}>
                <option value="">請選擇車站</option>
                {destination && !selectable.has(destination) && <option value={destination}>{destination}</option>}
                {choices.common.length > 0 && <optgroup label="上車站同一路線資料的車站（不代表這班車必停）">{choices.common.map((name) => <option value={name} key={`common-${name}`}>{name}</option>)}</optgroup>}
                {choices.other.length > 0 && <optgroup label="其他路線車站（可能需要轉乘）">{choices.other.map((name) => <option value={name} key={`other-${name}`}>{name}</option>)}</optgroup>}
              </select>
            </label>
            {destination && !selectable.has(destination) && <p className="note tight">目前輸入的「{destination}」不在這條線的候選清單；你仍可保留，或改選其他站。</p>}
            {choices.common.length === 0 && !destinationSearch.trim() && <p className="note tight">暫時未有這個上車站的共用路線候選；可搜尋並顯示其他車站。</p>}
            <label className="ack destination-other"><input type="checkbox" checked={showOther} onChange={(event) => setShowOther(event.target.checked)} /><span>也顯示其他路線的車站（可能要轉乘，未經程式驗證）</span></label>
          </>;
        })()}
      </>}
      {option && <>
        <p className="note tight">{ticket.trainName ? `${ticket.trainName}${destinationChanged ? "（目的站已改，不能當作新行程列車）" : ""} · ` : ""}{option.origin.company} · {option.origin.line}</p>
        <p className="note tight">{option.officialStops ? "列車資料涵蓋這段直達路線。" : "共同路段：請核對這班車是否直達及停站。"}</p>
        {(ticket.departureTime || ticket.arrivalTime) && <details className="ticket-times"><summary>票面時間</summary><p className="note tight">{ticket.departureTime ?? "未讀到"} 出發 → {ticket.arrivalTime ?? "未讀到"} 到站（日本時間）{ticket.travelDate ? ` · ${ticket.travelDate}` : ""}</p></details>}
        {!option.officialStops && <div className="journey-stop-choice" data-journey-required={!allStops && !customConfirmed ? "stops" : undefined}>
          <label className="ack"><input type="checkbox" checked={allStops} onChange={(event) => { setAllStops(event.target.checked); setCustomConfirmed(false); }} /><span>我現在坐的是各站停車，以上路段每站都停，並直達目的站</span></label>
          <details><summary>快速／特急：核對並選擇這班車的停站</summary>
            <p className="note tight">請按車內顯示或官方班表選，不能將經過但不停的站計入「提前兩站」。起站與目的站固定保留。</p>
            <div className="journey-stop-list">
              {names.map((name, index) => <label className="ack" key={`${name}-${index}`}><input type="checkbox" checked={index === 0 || index === names.length - 1 || customStops.includes(name)} disabled={index === 0 || index === names.length - 1} onChange={(event) => { setCustomStops((previous) => event.target.checked ? [...previous, name] : previous.filter((item) => item !== name)); setCustomConfirmed(false); setAllStops(false); }} /><span>{name}</span></label>)}
            </div>
            <label className="ack"><input type="checkbox" checked={customConfirmed} onChange={(event) => { setCustomConfirmed(event.target.checked); setAllStops(false); }} /><span>我已核對這班車會按上述次序停站，並直達目的站</span></label>
          </details>
        </div>}
        {journey ? <>
          <p className="journey-trigger" data-journey-warning-station={journey.line.stations[journey.triggerIndex].name}>會在「{journey.line.stations[journey.triggerIndex].name}」提醒：距離{journey.option.destination.name}尚有 2 個停站。</p>
          <details className="journey-stops-details"><summary>查看停站（{journey.line.stations.length} 站）</summary><ol className="journey-stops" data-journey-stops="on">{journey.line.stations.map((station, index) => <li key={`${station.name}-${index}`} data-journey-trigger={index === journey.triggerIndex ? station.name : undefined}>{station.name}{index === journey.triggerIndex && <strong> 提醒點</strong>}</li>)}</ol><p className="note tight">停站依據：{journey.stopProof === "official" ? "JR 列車資料" : "你核對的這班車"}。</p></details>
          {journey.startMode === "warn" && <label className="ack" data-journey-required={!warningAccepted ? "gps-warning" : undefined}><input type="checkbox" checked={warningAccepted} onChange={(event) => setWarningAccepted(event.target.checked)} /><span>我已核對這班車及路線；附近有平行線，GPS 可能對錯線，仍要開始</span></label>}
        </> : <p className="note tight">{option.officialStops || allStops || customConfirmed ? "這個設定不足兩個停站，不能做到提前兩站提醒；請核對落車站。" : "先核對停站，才能決定在哪一站提醒。"}</p>}
      </>}
      <div className="actions">
        <button className={gpsReady ? "action primary" : "secondary"} data-ticket-start="gps" data-start-ready={gpsReady ? "true" : "false"} type="button" onClick={requestStart}>我已上車，開始這趟提醒</button>
        {startAttempted && !gpsReady && <div ref={startFeedbackRef} className="start-feedback" data-start-feedback="on" tabIndex={-1}>
          <p role="alert">還未開始提醒：{startProblem}</p>
          <button className="secondary" type="button" data-start-next="on" onClick={completeNextStep}>{journey?.startMode === "blocked" ? "改用手動報站" : !journey && option && (allStops || customConfirmed || option.officialStops) ? "更改落車站" : "完成這一步"}</button>
        </div>}
        {journey && <>
          <button className="secondary" data-ticket-start="manual" type="button" onClick={() => onStart(journey, "manual")}>改用手動報站</button>
          <button className="secondary" data-ticket-start="demo" type="button" onClick={() => onStart(journey, "demo")}>示範提醒</button>
        </>}
      </div>
      {journey && <p className="note tight">{journey.startMode === "blocked" ? "這段不支援 GPS 提醒，可用手動報站。" : `在「${journey.option.origin.name}」上車後開始定位；途中加入請改用手動報站。`}</p>}
      <details className="app-details journey-other">
        <summary>其他設定方式</summary>
        <button className="secondary" data-journey-discard="on" type="button" onClick={onDiscard}>保留落車站，改用一般／轉乘設定</button>
      </details>
    </section>
  );
}
