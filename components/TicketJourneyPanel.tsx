"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildTicketJourney, proposeTicketJourneys, type TicketJourney } from "../lib/journey";
import { getDestinationChoices } from "../lib/destination-choices";
import type { OcrMatch } from "../lib/ocr-match";
import RouteFailureDiagram from "./RouteFailureDiagram";

export type TicketStartKind = "gps" | "manual" | "demo";

export default function TicketJourneyPanel({ ticket, destination, originIds, destinationIds, source = "ticket", onDestinationChange, onChooseOrigin, onChooseDestination, onStart, onDiscard, onTransfer }: {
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
  onTransfer?: () => void;
}) {
  const [origin, setOrigin] = useState("");
  const [destinationSearch, setDestinationSearch] = useState("");
  const [showOther, setShowOther] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [allStops, setAllStops] = useState(true);
  const [customStops, setCustomStops] = useState<string[]>([]);
  const [startAttempted, setStartAttempted] = useState(false);
  const startFeedbackRef = useRef<HTMLDivElement>(null);
  const destinationChanged = !!ticket.arrivalStation && destination.trim() !== ticket.arrivalStation;
  useEffect(() => {
    setChoice(null);
    setAllStops(true);
    setCustomStops([]);
    setStartAttempted(false);
  }, [destination, destinationIds, originIds]);
  const proposal = useMemo(() => proposeTicketJourneys(
    { ...ticket, departureStation: ticket.departureStation ?? (origin.trim() || null), trainName: destinationChanged ? null : ticket.trainName },
    destination,
    { originIds, destinationIds },
  ), [ticket, destination, origin, destinationChanged, originIds, destinationIds]);
  const option = proposal.options.find((item) => item.key === choice) ?? proposal.options[0] ?? null;
  useEffect(() => {
    setAllStops(true);
    setCustomStops([]);
  }, [option?.key]);
  const names = option?.baseLine.stations.map((station) => station.name) ?? [];
  const selectedNames = names.filter((name, index) => index === 0 || index === names.length - 1 || customStops.includes(name));
  const journey = option ? buildTicketJourney(option, customStops.length > 0
    ? { stopNames: selectedNames }
    : { allStops }) : null;
  const gpsReady = !!journey && journey.startMode !== "blocked";
  const reasonText = proposal.reason === "need-origin" ? "補上車站。"
    : proposal.reason === "need-destination" ? "補落車站。"
    : proposal.reason === "same-station" ? "上車同落車站相同。"
    : null;
  const failureText = proposal.failure ? `${proposal.failure.title}。${proposal.failure.hint}` : null;
  const startProblem = failureText ?? reasonText ?? (!option ? "先揀路段。"
    : !journey ? allStops || option.officialStops ? "不足兩個停站，改落車站。" : "先揀停站。"
    : journey.startMode === "blocked" ? "資料不足，未能推算位置。" : "會照樣開始，按站序修正。");
  const transferUseful = proposal.reason === "service-does-not-stop"
    || (proposal.reason === "coverage-unavailable" && proposal.failure?.kind === "data-gap");
  function requestStart() {
    if (gpsReady && journey) { onStart(journey, "gps"); return; }
    setStartAttempted(true);
    window.requestAnimationFrame(() => {
      startFeedbackRef.current?.scrollIntoView({ block: "center" });
      startFeedbackRef.current?.focus({ preventScroll: true });
    });
  }
  function completeNextStep() {
    if (journey?.startMode === "blocked") {
      setStartAttempted(true);
      return;
    }
    if (!journey && option && (allStops || option.officialStops)) {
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
      <div className="journey-edit">
        {onChooseOrigin && (source === "map" || !ticket.departureStation) && <button className="text-button" type="button" data-map-choose-origin="on" onClick={onChooseOrigin}>{ticket.departureStation ? "更改上車站" : "在地圖揀上車站"}</button>}
        {onChooseDestination && <button className="text-button" type="button" onClick={onChooseDestination}>{destination ? "在地圖更改落車站" : "在地圖揀落車站"}</button>}
      </div>
      {!ticket.departureStation && <label className="field">上車站<input value={origin} placeholder="補上未讀到的上車站" onChange={(event) => setOrigin(event.target.value)} /></label>}
      {reasonText && <p className="journey-reason" data-journey-reason={proposal.reason}>{reasonText}</p>}
      {proposal.failure && <RouteFailureDiagram failure={proposal.failure} />}
      {onTransfer && transferUseful && (
        <button className="text-button journey-transfer" data-journey-transfer="on" type="button" onClick={onTransfer}>
          試吓轉線
        </button>
      )}
      {proposal.options.length > 1 && (
        <div className="journey-choices" data-journey-required={!option ? "route" : undefined}>
          <p className="journey-label">邊段？</p>
          {proposal.options.map((item) => <button className={choice === item.key ? "result active" : "result"} key={item.key} type="button" onClick={() => setChoice(item.key)}>
            {item.origin.name} → {item.destination.name}<small>{item.origin.company} · {item.origin.line}</small>
          </button>)}
        </div>
      )}
      {!option && ticket.departureStation && !destinationIds && <>
        <label className="field destination-search">搵落車站<input data-destination-search="on" type="search" value={destinationSearch} onChange={(event) => setDestinationSearch(event.target.value)} placeholder="輸入站名" /></label>
        {(() => {
          const choices = getDestinationChoices(ticket.departureStation, destinationSearch, showOther, destination);
          const selectable = new Set([...choices.common, ...choices.other]);
          return <>
            <label className="field destination-select">落車站
              <select data-destination-choice="on" value={choices.selected ?? (destination && !selectable.has(destination) ? destination : "")} onChange={(event) => onDestinationChange(event.target.value)}>
                <option value="">揀站</option>
                {destination && !selectable.has(destination) && <option value={destination}>{destination}</option>}
                {choices.common.length > 0 && <optgroup label="同線">{choices.common.map((name) => <option value={name} key={`common-${name}`}>{name}</option>)}</optgroup>}
                {choices.other.length > 0 && <optgroup label="其他線">{choices.other.map((name) => <option value={name} key={`other-${name}`}>{name}</option>)}</optgroup>}
              </select>
            </label>
            {destination && !selectable.has(destination) && <p className="note tight">「{destination}」唔喺候選。</p>}
            {choices.common.length === 0 && !destinationSearch.trim() && <p className="note tight">冇同線候選，可搜尋其他站。</p>}
            <label className="ack destination-other"><input type="checkbox" checked={showOther} onChange={(event) => setShowOther(event.target.checked)} /><span>顯示其他線</span></label>
          </>;
        })()}
      </>}
      {option && <>
        <p className="journey-line">
          {!destinationChanged && ticket.trainName ? `${ticket.trainName} · ` : ""}{option.origin.company} · {option.origin.line}{option.officialStops ? " · 直達" : ""}
        </p>
        {(ticket.departureTime || ticket.arrivalTime) && <details className="ticket-times"><summary>票面時間</summary><p className="note tight">{ticket.departureTime ?? "未讀到"} 出發 → {ticket.arrivalTime ?? "未讀到"} 到站（日本時間）{ticket.travelDate ? ` · ${ticket.travelDate}` : ""}</p></details>}
        {!option.officialStops && <details className="journey-stop-choice" data-journey-required={!allStops && customStops.length === 0 ? "stops" : undefined}>
          <summary>停站設定{allStops ? "：各站停車" : ""}</summary>
          <label className="ack"><input type="checkbox" checked={allStops} onChange={(event) => setAllStops(event.target.checked)} /><span>各站停車</span></label>
          <p className="note tight">特急請只勾選實際停站。</p>
            <div className="journey-stop-list">
              {names.map((name, index) => <label className="ack" key={`${name}-${index}`}><input type="checkbox" checked={index === 0 || index === names.length - 1 || customStops.includes(name)} disabled={index === 0 || index === names.length - 1} onChange={(event) => { setCustomStops((previous) => event.target.checked ? [...previous, name] : previous.filter((item) => item !== name)); setAllStops(false); }} /><span>{name}</span></label>)}
            </div>
        </details>}
        {journey ? <>
          <p className="journey-trigger" data-journey-warning-station={journey.line.stations[journey.triggerIndex].name}>在「{journey.line.stations[journey.triggerIndex].name}」提醒落車</p>
          <details className="journey-stops-details"><summary>睇停站（{journey.line.stations.length} 站）</summary><ol className="journey-stops" data-journey-stops="on">{journey.line.stations.map((station, index) => <li key={`${station.name}-${index}`} data-journey-trigger={index === journey.triggerIndex ? station.name : undefined}>{station.name}{index === journey.triggerIndex && <strong> 提醒點</strong>}</li>)}</ol><p className="note tight">依據：{journey.stopProof === "official" ? "JR 班表" : allStops ? "各站停車" : "你選的停站"}。</p></details>
          {journey.startMode === "warn" && <p className="journey-warn" data-journey-warning="on">站距短，定位可能偏線；會按站序修正。</p>}
        </> : <p className="note tight">{option.officialStops || allStops ? "不足兩個停站，改落車站。" : "先揀停站。"}</p>}
      </>}
      {!proposal.failure && <>
        <button className={gpsReady ? "action primary journey-start" : "secondary journey-start"} data-ticket-start="gps" data-start-ready={gpsReady ? "true" : "false"} type="button" onClick={requestStart}>{journey?.startMode === "blocked" ? "未能開始" : "開始提醒"}</button>
        {startAttempted && !gpsReady && <div ref={startFeedbackRef} className="start-feedback" data-start-feedback="on" tabIndex={-1}>
          <p role="alert">{startProblem}</p>
          <button className="secondary" type="button" data-start-next="on" onClick={completeNextStep}>{!journey && option && (allStops || option.officialStops) ? "更改落車站" : "完成這一步"}</button>
        </div>}
      </>}
      {journey && <button className="text-button journey-demo" data-ticket-start="demo" type="button" onClick={() => onStart(journey, "demo")}>示範</button>}
      <details className="journey-more">
        <summary>更多</summary>
        <button className="text-button" data-journey-discard="on" type="button" onClick={onDiscard}>改用轉乘設定</button>
      </details>
    </section>
  );
}
