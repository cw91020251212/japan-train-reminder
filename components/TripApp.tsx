"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ATTRIBUTION,
  CATALOG,
  lineFor,
  playbackFixes,
  sameNameRows,
  searchStations,
  startMode,
  stationsOnPath,
  type CatalogStation,
} from "../lib/catalog";
import { applyOcrText } from "../lib/ocr-match";
import type { LineGeom } from "../lib/geo";
import {
  formatCountdown,
  heldStationIndex,
  shouldResumeWatch,
  STATION_GAP_SECONDS,
  tickingRemainingSeconds,
  timetableCountdown,
} from "../lib/cover";
import { canManualDestination, isManualReason, MANUAL_NOTE, manualNext, manualStations, tapManual } from "../lib/manual";
import { ESTIMATE_NOTE, publishedTimetable, TIMETABLE_NOTE } from "../lib/timetable";
import { gpsButtonState, shouldFeedMatcher } from "../lib/gps";
import { REASON_LABEL } from "../lib/grade";
import { answerAsk, initialState, nextPassedIndex, step, type AskAnswer, type MatcherState, type StepEvent } from "../lib/matcher";
import { shouldRaiseNotification } from "../lib/notify";
import { planTransfer } from "../lib/transfer";
import LineMap from "./LineMap";
import RouteFlow from "./RouteFlow";

const LEAD = 2;

function beep(ctx: AudioContext) {
  const now = ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const start = now + i * 0.26;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    osc.start(start);
    osc.stop(start + 0.22);
  }
}

function statusLabel(status: MatcherState["status"], mode: "idle" | "playback" | "gps" | "cover" | "manual") {
  if (status === "wrong-line") return "不在這條線";
  if (status === "reversed") return "方向相反";
  if (status === "ask") return "請你確認";
  if (status === "paused") return "暫停";
  if (status === "seeking") return "還未對上這條線";
  if (mode === "playback") return "示範播放";
  if (mode === "gps") return "實測";
  if (mode === "manual") return "手動點站";
  if (mode === "cover") return "畫面已離開";
  return "已停止";
}

function formalText(line: LineGeom, destinationIndex: number, leg: "transfer" | "destination") {
  const trigger = destinationIndex - LEAD;
  const ahead = line.stations
    .slice(trigger + 1, destinationIndex + 1)
    .map((station) => station.name)
    .join("、");
  const place = leg === "transfer" ? "轉車" : "目的地";
  return `進入${line.stations[trigger].name}。${place}${line.stations[destinationIndex].name}還有 ${LEAD} 站：${ahead}。`;
}

export default function TripApp() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CatalogStation | null>(null);
  const [matcher, setMatcher] = useState<MatcherState>(initialState);
  const [mode, setMode] = useState<"idle" | "playback" | "gps" | "cover" | "manual">("idle");
  const [manualHere, setManualHere] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState<{ index: number; atMs: number } | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const manualLatch = useRef({ latched: false, arrived: false });
  const [cover, setCover] = useState<{ atMs: number; kind: "gps" | "playback"; heldIndex: number | null } | null>(null);
  const [coverNow, setCoverNow] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [bannerWarn, setBannerWarn] = useState(false);
  const [hiddenNote, setHiddenNote] = useState<string | null>(null);
  const [gpsMeta, setGpsMeta] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [transferOn, setTransferOn] = useState(false);
  const [rideQuery, setRideQuery] = useState("");
  const [riding, setRiding] = useState<CatalogStation | null>(null);
  const [transferStop, setTransferStop] = useState<CatalogStation | null>(null);
  const [changed, setChanged] = useState(false);
  const [nextLeg, setNextLeg] = useState<CatalogStation | null>(null);
  const [secondOn, setSecondOn] = useState(false);
  const [secondQuery, setSecondQuery] = useState("");
  const [secondRiding, setSecondRiding] = useState<CatalogStation | null>(null);
  const [secondStop, setSecondStop] = useState<CatalogStation | null>(null);
  const [changedAgain, setChangedAgain] = useState(false);
  const [ocrNote, setOcrNote] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [notifyPerm, setNotifyPerm] = useState<NotificationPermission | "unsupported">("default");
  const confirmRef = useRef<HTMLElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const watchRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const matcherRef = useRef(matcher);
  const modeRef = useRef(mode);
  const coverKindRef = useRef<"gps" | "playback" | null>(null);
  const resumeGpsRef = useRef<() => void>(() => {});
  modeRef.current = mode;

  const results = useMemo(() => searchStations(query), [query]);
  const plan = selected && transferOn
    ? planTransfer({
        destination: selected,
        riding,
        transfer: transferStop,
        changed,
        next: nextLeg,
        second: secondOn,
        secondRiding,
        secondTransfer: secondStop,
        changedAgain,
      })
    : null;
  const target = !selected ? null : !transferOn ? selected : plan && "target" in plan ? plan.target : null;
  const line = useMemo(() => (target?.pathId ? lineFor(target.pathId) : null), [target]);
  const destinationIndex = target?.lineIndex ?? null;
  const starting = target ? startMode(target) : "blocked";
  const canRun = starting === "auto" || (starting === "warn" && ack);
  const manualRows = useMemo(
    () => (target && isManualReason(target.reason) ? manualStations(CATALOG, target) : []),
    [target],
  );
  const manualNames = manualRows.map((stop) => stop.name);
  const manualOk =
    !!target &&
    isManualReason(target.reason) &&
    destinationIndex !== null &&
    canManualDestination(destinationIndex, manualRows.length, LEAD);
  const legKind = plan?.kind === "to-transfer" || plan?.kind === "to-second-transfer" ? "transfer" : "destination";
  const rideResults = useMemo(() => searchStations(rideQuery), [rideQuery]);
  const secondResults = useMemo(() => searchStations(secondQuery), [secondQuery]);
  const transferRows = useMemo(
    () => (riding?.pathId ? stationsOnPath(riding.pathId) : []),
    [riding],
  );
  const nextRows = useMemo(() => (selected ? sameNameRows(selected.name) : []), [selected]);
  const secondRows = useMemo(
    () => (secondRiding?.pathId ? stationsOnPath(secondRiding.pathId) : []),
    [secondRiding],
  );

  function clearTransfer() {
    setTransferOn(false);
    setRiding(null);
    setTransferStop(null);
    setChanged(false);
    setNextLeg(null);
    setSecondOn(false);
    setSecondQuery("");
    setSecondRiding(null);
    setSecondStop(null);
    setChangedAgain(false);
    setAck(false);
  }
  const triggerIndex = destinationIndex !== null && destinationIndex >= LEAD ? destinationIndex - LEAD : null;
  const passIndex = line ? nextPassedIndex(matcher, line.stations.length) : null;
  const passName = line && passIndex !== null ? line.stations[passIndex].name : null;
  const gpsState = gpsButtonState({ canRun, mode });
  const lineRef = useRef(line);
  const destRef = useRef(destinationIndex);
  const legRef = useRef<"transfer" | "destination">(legKind);
  lineRef.current = line;
  destRef.current = destinationIndex;
  legRef.current = legKind;

  async function onPhoto(file: File | undefined) {
    if (!file || ocrBusy) return;
    setOcrBusy(true);
    setOcrNote("正在這部裝置上辨識。相片只留在記憶體，不上傳、不儲存。");
    stopMoving();
    setMode("idle");
    setSelected(null);
    clearTransfer();
    resetMatcher();
    setBanner(null);
    try {
      const { recognizeStationPhoto } = await import("../lib/recognize-photo");
      const text = await recognizeStationPhoto(file);
      const applied = applyOcrText(text);
      setQuery(applied.query);
      setSelected(applied.selected);
      setOcrNote(
        applied.query
          ? `辨識到「${applied.query}」。請在下面點站名、公司、路線。辨識錯了也不會自動開始。`
          : "認不出站名。請改打字，或再拍一張。",
      );
    } catch {
      setSelected(null);
      setOcrNote("辨識失敗。相片沒有上傳。請改打字，或再試一張。");
    } finally {
      setOcrBusy(false);
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  useEffect(() => {
    if (!("Notification" in window)) {
      setNotifyPerm("unsupported");
      return;
    }
    setNotifyPerm(Notification.permission);
  }, []);

  function unlockAudio() {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioRef.current) audioRef.current = new AudioCtx();
    void audioRef.current.resume();
  }

  async function askNotify() {
    if (!("Notification" in window)) {
      setNotifyPerm("unsupported");
      return;
    }
    const result = await Notification.requestPermission();
    setNotifyPerm(result);
  }

  function sound() {
    if (audioRef.current) beep(audioRef.current);
  }

  function raiseNotification(text: string) {
    const permission = "Notification" in window ? Notification.permission : "unsupported";
    if (!shouldRaiseNotification({ permission, visible: document.visibilityState === "visible", formal: true })) return;
    new Notification("終點前提醒", { body: text });
  }

  function applyEvent(
    event: StepEvent,
    here: number | null,
    active: LineGeom,
    dest: number,
    leg: "transfer" | "destination",
  ) {
    if (event.formal) {
      const text = formalText(active, dest, leg);
      setBanner(text);
      setBannerWarn(false);
      sound();
      raiseNotification(text);
    } else if (event.early) {
      const text = "位置暫停，可能已進入提醒範圍。這不是正式提醒。";
      setBanner(text);
      setBannerWarn(true);
      sound();
    } else if (event.arrived) {
      const text =
        leg === "transfer"
          ? `進入${active.stations[dest].name}。請按我已轉車，再選下一條線。`
          : here === dest
            ? `進入${active.stations[dest].name}。行程結束。`
            : "可能已到目的站。";
      setBanner(text);
      setBannerWarn(false);
      sound();
    }
  }

  function resetMatcher() {
    const fresh = initialState();
    matcherRef.current = fresh;
    setMatcher(fresh);
    setConfirmed(null);
  }

  function stopMoving() {
    sessionRef.current += 1;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
  }

  function commit(
    result: { state: MatcherState; event: StepEvent },
    active: LineGeom,
    dest: number,
    leg: "transfer" | "destination",
  ) {
    matcherRef.current = result.state;
    setMatcher(result.state);
    applyEvent(result.event, result.state.here, active, dest, leg);
    if (result.state.arrived) {
      stopMoving();
      setMode("idle");
      setGpsMeta(null);
    }
  }

  function ingest(
    active: LineGeom,
    dest: number,
    leg: "transfer" | "destination",
    fix: { lat: number; lng: number; accuracyM: number; atMs: number },
    nowMs: number,
  ) {
    if (!shouldFeedMatcher(document.visibilityState)) return;
    commit(step(matcherRef.current, { fix, nowMs }, active, dest, LEAD), active, dest, leg);
  }

  function replyAsk(answer: AskAnswer) {
    if (!line) return;
    const next = answerAsk(matcherRef.current, answer, Date.now(), line);
    matcherRef.current = next;
    setMatcher(next);
    if (next.status === "wrong-line") {
      setBanner("你選了下錯車。已停止沿這條線推算。");
      setBannerWarn(true);
    }
  }

  useEffect(() => () => stopMoving(), []);

  useEffect(() => {
    if (mode !== "cover") return;
    const timer = window.setInterval(() => setCoverNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (mode === "idle") return;
    // Display clock only. It must not call the matcher or change the station.
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (mode === "idle" || mode === "manual" || matcher.here === null) return;
    setConfirmed((prev) => (prev && prev.index === matcher.here ? prev : { index: matcher.here as number, atMs: Date.now() }));
  }, [matcher.here, mode]);

  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        const running = modeRef.current;
        if (running !== "gps" && running !== "playback") return;
        const held = heldStationIndex(matcherRef.current);
        coverKindRef.current = running;
        modeRef.current = "cover";
        setCover({ atMs: Date.now(), kind: running, heldIndex: held });
        setCoverNow(Date.now());
        stopMoving();
        setMode("cover");
        setGpsMeta(null);
        return;
      }
      if (document.visibilityState === "visible" && modeRef.current === "cover" && shouldResumeWatch(coverKindRef.current)) {
        resumeGpsRef.current();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!selected) return;
    confirmRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  function startPlayback() {
    if (!line || destinationIndex === null || destinationIndex < LEAD) return;
    const active = line;
    const dest = destinationIndex;
    unlockAudio();
    stopMoving();
    setHiddenNote(null);
    setBanner(null);
    setGpsMeta(null);
    resetMatcher();
    setCover(null);
    coverKindRef.current = "playback";
    setMode("playback");
    const session = sessionRef.current;
    const radius = Math.min(...active.radiusM);
    const stepMeters = Number.isFinite(radius) && radius > 0 ? Math.min(200, Math.max(25, radius * 0.6)) : 200;
    const fixes = playbackFixes(active, stepMeters, 2000, Date.now());
    const tick = fixes.length > 70 ? 40 : 350;
    let index = 0;
    timerRef.current = window.setInterval(() => {
      if (session !== sessionRef.current) return;
      const fix = fixes[index];
      if (!fix) {
        stopMoving();
        setMode("idle");
        return;
      }
      index += 1;
      ingest(active, dest, legKind, fix, fix.atMs);
    }, tick);
  }

  function beginWatch(resume: boolean) {
    const active = lineRef.current;
    const dest = destRef.current;
    const leg = legRef.current;
    if (!active || dest === null || dest < LEAD) return;
    if (!navigator.geolocation) {
      setBanner("這部瀏覽器沒有定位。");
      setBannerWarn(true);
      return;
    }
    unlockAudio();
    stopMoving();
    setHiddenNote(null);
    setGpsMeta(null);
    if (!resume) {
      setBanner(null);
      resetMatcher();
      setCover(null);
    }
    if (resume && matcherRef.current.lastGood) {
      const refreshed = {
        ...matcherRef.current,
        lastGood: { ...matcherRef.current.lastGood, atMs: Date.now() },
      };
      matcherRef.current = refreshed;
      setMatcher(refreshed);
    }
    coverKindRef.current = "gps";
    modeRef.current = "gps";
    setMode("gps");
    const session = sessionRef.current;
    timerRef.current = window.setInterval(() => {
      if (session !== sessionRef.current) return;
      if (!shouldFeedMatcher(document.visibilityState)) return;
      commit(step(matcherRef.current, { nowMs: Date.now() }, active, dest, LEAD), active, dest, leg);
    }, 1000);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (session !== sessionRef.current) return;
        setGpsMeta(`精度 ${Math.round(pos.coords.accuracy)} 公尺`);
        if (resume) setCover(null);
        ingest(
          active,
          dest,
          leg,
          {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            atMs: pos.timestamp,
          },
          Date.now(),
        );
      },
      () => {
        if (session !== sessionRef.current) return;
        setBanner("定位被拒絕或失敗。可以改播示範行程。");
        setBannerWarn(true);
        stopMoving();
        if (resume && coverKindRef.current === "gps") {
          modeRef.current = "cover";
          setMode("cover");
          return;
        }
        setCover(null);
        coverKindRef.current = null;
        setMode("idle");
        setGpsMeta(null);
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 },
    );
  }

  function startGps() {
    beginWatch(false);
  }

  function resetManual() {
    manualLatch.current = { latched: false, arrived: false };
    setManualHere(null);
    setConfirmed(null);
  }

  function startManual() {
    if (!manualOk) return;
    stopMoving();
    resetManual();
    setBanner(null);
    setBannerWarn(false);
    unlockAudio();
    modeRef.current = "manual";
    setMode("manual");
  }

  function onManualTap(index: number) {
    if (destinationIndex === null || manualNames.length === 0) return;
    const result = tapManual({
      formalLatched: manualLatch.current.latched,
      arrived: manualLatch.current.arrived,
      tapped: index,
      destination: destinationIndex,
      count: manualNames.length,
      lead: LEAD,
      names: manualNames,
    });
    manualLatch.current = { latched: result.formalLatched, arrived: result.arrived };
    setManualHere(result.here);
    setConfirmed({ index: result.here, atMs: Date.now() });
    setClockNow(Date.now());
    if (result.text) {
      setBanner(result.text);
      setBannerWarn(false);
    }
    if (result.formal && result.text) {
      sound();
      raiseNotification(result.text);
    }
  }

  resumeGpsRef.current = () => beginWatch(true);

  const hereName = !line || matcher.here === null ? "站間" : line.stations[matcher.here]?.name ?? "站間";
  const nextName = !line
    ? "—"
    : matcher.here === null
      ? matcher.frontier === null
        ? "—"
        : line.stations[Math.min(matcher.frontier + 1, line.stations.length - 1)].name
      : matcher.here >= line.stations.length - 1
        ? "—"
        : line.stations[matcher.here + 1].name;
  const remaining = !line || matcher.here === null || destinationIndex === null ? null : Math.max(destinationIndex - matcher.here, 0);
  const shownNext = mode === "manual" ? (manualNext(manualHere, destinationIndex ?? -1, manualNames) ?? "—") : matcher.armed ? nextName : "—";
  const shownRemaining =
    mode === "manual" && manualHere !== null && destinationIndex !== null ? Math.abs(destinationIndex - manualHere) : remaining;
  const nextIndex = !line
    ? null
    : matcher.here === null
      ? matcher.frontier === null
        ? null
        : Math.min(matcher.frontier + 1, line.stations.length - 1)
        : matcher.here >= line.stations.length - 1
          ? null
          : matcher.here + 1;
  const coverView =
    mode === "cover" && cover && line && cover.heldIndex !== null && destinationIndex !== null
      ? timetableCountdown({
          stations: line.stations,
          gapSeconds: line.gapSeconds,
          heldIndex: cover.heldIndex,
          destinationIndex,
          elapsedMs: Math.max(0, coverNow - cover.atMs),
        })
      : null;
  const remainFrom = confirmed?.index ?? null;
  const remainStops = remainFrom === null || destinationIndex === null ? null : Math.abs(destinationIndex - remainFrom);
  const remainGaps = mode === "manual" ? manualNames.slice(0, -1).map(() => STATION_GAP_SECONDS) : (line?.gapSeconds ?? null);
  const remainSeconds =
    remainFrom !== null && confirmed !== null && remainGaps && destinationIndex !== null
      ? tickingRemainingSeconds({
          gapSeconds: remainGaps,
          fromIndex: remainFrom,
          destinationIndex,
          confirmedAtMs: confirmed.atMs,
          nowMs: clockNow,
        })
      : null;
  const remainMinutes = remainSeconds === null ? null : formatCountdown(remainSeconds);
  const published = publishedTimetable(target?.pathId ?? null);
  const usingTimetable = !!published && !!line && line.gapSeconds.join(",") === published.gaps.join(",");

  return (
    <main className="app">
      {mode !== "idle" && (
        <section className="ride" data-ride="on" data-manual={mode === "manual" ? "on" : undefined}>
          {mode === "manual" && (
            <p className="manual-note" data-manual-gps="off">
              {MANUAL_NOTE}
            </p>
          )}
          <p className="ride-kicker">下一站</p>
          <p className="ride-next" data-next={mode === "manual" ? (shownNext === "—" ? "" : shownNext) : matcher.armed ? nextName : ""}>
            {shownNext}
          </p>
          <p
            className="ride-remain"
            data-remaining={remainStops === null ? "" : String(remainStops)}
            data-minutes={remainMinutes ?? ""}
            data-minute-seconds={remainSeconds === null ? "" : String(Math.max(0, Math.floor(remainSeconds)))}
          >
            {remainStops === null ? "剩餘 —" : `剩餘 ${remainStops} 站`}
            {remainMinutes !== null && <span className="ride-minutes"> · {remainMinutes}</span>}
          </p>
          <p className="ride-source" data-train-source={usingTimetable ? "timetable" : "estimate"}>
            {usingTimetable && published ? `${TIMETABLE_NOTE}${published.company}，${published.license}。` : ESTIMATE_NOTE}
          </p>
          {mode === "cover" && cover && (
            <div className="cover" data-cover="on" data-cover-held={coverView?.heldName ?? ""}>
              <p className="cover-kicker">定位已停</p>
              <p className="cover-held">{coverView?.heldName || "尚未確認車站"}</p>
              {coverView && coverView.stops.length > 0 && (
                <ol className="cover-list">
                  {coverView.stops.map((stop) => (
                    <li key={stop.index} data-cover-stop={stop.name} data-cover-seconds={String(Math.max(0, stop.secondsLeft))}>
                      <span>{stop.name}</span>
                      <b>{formatCountdown(stop.secondsLeft)}</b>
                      {stop.secondsLeft <= 0 && <small>時刻表這段已到，定位沒有確認</small>}
                    </li>
                  ))}
                </ol>
              )}
              <p className="cover-note">
                沒有在背景定位。{cover.kind === "gps" ? "回到這個畫面會再看定位。" : "示範停在這一站。"}
              </p>
            </div>
          )}
          {line && (
            <>
              <LineMap
                line={line}
                here={matcher.here}
                nextIndex={nextIndex}
                destinationIndex={destinationIndex}
                chainage={matcher.lastGood?.c ?? null}
              />
              <RouteFlow
                line={line}
                here={matcher.here}
                nextIndex={nextIndex}
                destinationIndex={destinationIndex}
                chainage={matcher.lastGood?.c ?? null}
                frontier={matcher.frontier}
              />
            </>
          )}
          {banner && mode !== "manual" && (
            <p className={bannerWarn ? "ride-alert warn" : "ride-alert"} data-alert="on">
              {banner}
            </p>
          )}
          {mode === "manual" && banner && (
            <p className={bannerWarn ? "ride-alert warn" : "ride-alert"} data-alert="on">
              {banner}
            </p>
          )}
          {mode === "manual" && (
            <div className="manual-stops">
              {manualRows.map((stop) => (
                <button
                  key={stop.id}
                  className={manualHere === stop.lineIndex ? "result active" : "result"}
                  type="button"
                  data-manual-stop={stop.name}
                  data-manual-here={manualHere === stop.lineIndex ? stop.name : undefined}
                  onClick={() => onManualTap(stop.lineIndex ?? -1)}
                >
                  {stop.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      {mode === "idle" && (
      <>
      <header className="top">
        <p className="kicker">畫面開著才算數</p>
        <h1>終點前提醒</h1>
        <p>提前 2 站。點一列站名、公司、路線才算確認。</p>
      </header>
      <div className="panel">
        <label className="field">
          目的站
          <input
            value={query}
            placeholder="例如 青梅 或 新宿"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {selected && (
        <section className="confirm" ref={confirmRef}>
          <p className="photo-label">已選</p>
          <p className="confirm-name">{selected.name}</p>
          <p className="confirm-meta">
            {selected.company} · {selected.line}
          </p>
        </section>
      )}
      {target && starting === "blocked" && target.grade === "C" && isManualReason(target.reason) && manualOk && (
        <div className="panel" data-manual="offer">
          <p className="note">{MANUAL_NOTE}</p>
          <div className="actions tight">
            <button className="action primary" type="button" data-manual="start" onClick={startManual}>
              開始手動行程
            </button>
          </div>
        </div>
      )}
      {target && starting === "blocked" && target.grade === "C" && isManualReason(target.reason) && !manualOk && (
        <p className="note">這段不用定位。這站往回數不到 2 站，不能提前 2 站提醒。</p>
      )}
      {target && starting === "blocked" && target.grade === "C" && !isManualReason(target.reason) && (
        <p className="note">{REASON_LABEL[target.reason]}。這筆仍在目錄裡，不能開始。</p>
      )}
      {target && starting === "blocked" && target.grade !== "C" && destinationIndex !== null && destinationIndex < LEAD && (
        <p className="note">這站往回數不到 2 站，不能提前 2 站提醒。請選這條路段上更後面的站。</p>
      )}
      {starting === "warn" && (
        <div className="banner warn">
          <p>這段站距短，或跟別的線靠得很近。定位可能對到旁邊的路線，提醒可能響錯。</p>
          <label className="ack">
            <input
              type="checkbox"
              name="ack-ambiguous"
              checked={ack}
              onChange={(event) => setAck(event.target.checked)}
            />
            <span>我看過了：定位可能不准，仍要提前 2 站提醒</span>
          </label>
        </div>
      )}
      <div className="results">
        {results.map((station) => (
          <button
            key={station.id}
            className={selected?.id === station.id ? "result active" : "result"}
            onClick={() => {
              stopMoving();
              setMode("idle");
              setSelected(station);
              clearTransfer();
              resetMatcher();
              setBanner(null);
            }}
            type="button"
          >
            {station.name}
            <small>
              {station.company} · {station.line}
              {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
            </small>
          </button>
        ))}
      </div>
      {query.trim() !== "" && results.length === 0 && <p className="note">沒有這個站名。</p>}
      {selected && !transferOn && (
        <div className="actions tight">
          <button
            className="secondary"
            type="button"
            onClick={() => {
              stopMoving();
              setMode("idle");
              clearTransfer();
              setTransferOn(true);
              resetMatcher();
            }}
          >
            目的站不在我現在這條線上
          </button>
        </div>
      )}
      </>
      )}
      {selected && transferOn && (
        <section className="panel">
          <p className="photo-label">最多轉兩次</p>
          <p className="note tight">先選你現在坐的線。轉車站要在這條線上，提前 2 站提醒，路線等級跟直達一樣。確認轉車後，可以再指定第二次轉車，或直接選目的站所在的線。程式不會代你找路線，也不會轉第三次。</p>
          {!changed && (
            <>
              <label className="field">
                現在這條線
                <input
                  value={rideQuery}
                  placeholder="例如 五反田"
                  onChange={(event) => setRideQuery(event.target.value)}
                />
              </label>
              <div className="results">
                {rideResults.map((station) => (
                  <button
                    key={station.id}
                    className={riding?.id === station.id ? "result active" : "result"}
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setRiding(station);
                      setTransferStop(null);
                      setSecondOn(false);
                      setSecondRiding(null);
                      setSecondStop(null);
                      setChangedAgain(false);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          {plan?.kind === "direct" && <p className="note">目的站就在這條線上，不用轉車。</p>}
          {plan?.kind === "need-transfer" && riding && !riding.pathId && (
            <p className="note">{REASON_LABEL[riding.reason]}。這條線不能用來提醒轉車。</p>
          )}
          {plan?.kind === "need-transfer" && riding?.pathId && (
            <>
              <p className="note">選一個轉車站。它必須在 {riding.line} 這一段上。</p>
              <div className="results">
                {transferRows.map((station) => (
                  <button
                    key={station.id}
                    className={transferStop?.id === station.id ? "result active transfer-stop" : "result transfer-stop"}
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setTransferStop(station);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          {plan?.kind === "to-transfer" && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                stopMoving();
                setMode("idle");
                setChanged(true);
                setNextLeg(null);
                setAck(false);
                resetMatcher();
                setBanner(null);
              }}
            >
              我已轉車
            </button>
          )}
          {plan?.kind === "need-next" && (
            <>
              <p className="note">選目的站所在的線。若還要再轉一次，第二個轉車站同樣提前 2 站，也要通過同樣的路線等級。</p>
              <button
                className="secondary"
                type="button"
                data-second-transfer="open"
                onClick={() => {
                  stopMoving();
                  setMode("idle");
                  setSecondOn(true);
                  setSecondRiding(null);
                  setSecondStop(null);
                  setChangedAgain(false);
                  setNextLeg(null);
                  setAck(false);
                  resetMatcher();
                  setBanner(null);
                }}
              >
                還要再轉一次
              </button>
              <div className="results">
                {nextRows.map((station) => (
                  <button
                    key={station.id}
                    className="result next-line"
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setNextLeg(station);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          {plan?.kind === "need-second-line" && (
            <>
              <p className="note">第二次轉車。選你轉車後坐的線。</p>
              <label className="field">
                轉車後這條線
                <input
                  value={secondQuery}
                  placeholder="例如 日野"
                  onChange={(event) => setSecondQuery(event.target.value)}
                />
              </label>
              <div className="results">
                {secondResults.map((station) => (
                  <button
                    key={station.id}
                    className={secondRiding?.id === station.id ? "result active" : "result"}
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setSecondRiding(station);
                      setSecondStop(null);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          {plan?.kind === "need-second-transfer" && secondRiding && !secondRiding.pathId && (
            <p className="note">{REASON_LABEL[secondRiding.reason]}。這條線不能用來提醒轉車。</p>
          )}
          {plan?.kind === "need-second-transfer" && secondRiding?.pathId && (
            <>
              <p className="note">選第二個轉車站。它必須在 {secondRiding.line} 這一段上。提前 2 站提醒。</p>
              <div className="results">
                {secondRows.map((station) => (
                  <button
                    key={station.id}
                    className={secondStop?.id === station.id ? "result active transfer-stop" : "result transfer-stop"}
                    data-transfer-leg="2"
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setSecondStop(station);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          {plan?.kind === "to-second-transfer" && secondStop && (
            <>
              <p className="note" data-second-transfer="ready">
                第二次轉車：{secondStop.name}。提前 2 站。{REASON_LABEL[secondStop.reason]}
              </p>
              <button
                className="secondary"
                type="button"
                data-transfer-leg="2"
                onClick={() => {
                  stopMoving();
                  setMode("idle");
                  setChangedAgain(true);
                  setNextLeg(null);
                  setAck(false);
                  resetMatcher();
                  setBanner(null);
                }}
              >
                我已轉車
              </button>
            </>
          )}
          {plan?.kind === "need-final" && (
            <>
              <p className="note">選最後這條線上的目的站。只列出同名的站。不能再轉第三次。</p>
              <div className="results">
                {nextRows.map((station) => (
                  <button
                    key={station.id}
                    className="result next-line"
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setNextLeg(station);
                      setAck(false);
                      resetMatcher();
                      setBanner(null);
                    }}
                  >
                    {station.name}
                    <small>
                      {station.company} · {station.line}
                      {station.rideable ? "" : ` · ${REASON_LABEL[station.reason]}`}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            className="stop"
            type="button"
            onClick={() => {
              stopMoving();
              setMode("idle");
              clearTransfer();
            }}
          >
            取消轉車
          </button>
        </section>
      )}
      <div className="dock">
        <button
          className={gpsState === "watching" ? "action primary live" : "action primary"}
          type="button"
          data-gps={gpsState}
          data-manual-gps={mode === "manual" ? "off" : undefined}
          aria-pressed={gpsState === "watching"}
          disabled={gpsState !== "ready"}
          onClick={startGps}
        >
          {mode === "manual" ? "這趟不用定位" : gpsState === "watching" ? "定位中" : "用畫面定位"}
        </button>
        <div className="dock-row">
          <button className="secondary" type="button" disabled={mode !== "idle" || !canRun} onClick={startPlayback}>
            播放示範
          </button>
          <button
            className="stop"
            type="button"
            onClick={() => {
              stopMoving();
              setCover(null);
              coverKindRef.current = null;
              resetManual();
              modeRef.current = "idle";
              setMode("idle");
            }}
          >
            停止
          </button>
        </div>
      </div>
      {matcher.status === "ask" && passName && (
        <div className="banner warn" data-ask="open">
          <p>定位斷了，空白已經跨過兩站。不猜你過了哪一站。</p>
          <div className="ask">
            <button className="action" type="button" data-ask-answer="not-yet" onClick={() => replyAsk("not-yet")}>
              還沒到{passName}
            </button>
            <button className="action" type="button" data-ask-answer="passed-next" onClick={() => replyAsk("passed-next")}>
              已過{passName}
            </button>
            <button className="stop" type="button" data-ask-answer="wrong-train" onClick={() => replyAsk("wrong-train")}>
              下錯車
            </button>
          </div>
        </div>
      )}
      {mode === "idle" && hiddenNote && <div className="banner warn">{hiddenNote}</div>}
      {mode === "idle" && banner && <div className={bannerWarn ? "banner warn" : "banner"}>{banner}</div>}
      {mode === "idle" && (
      <>
      <div className="panel">
        <p className="photo-label">用相片認站</p>
        <p className="note tight">拍照或選一張站名相片。辨識在這部裝置的記憶體完成，不上傳、不儲存。結果只填進搜尋，要點下面的站名、公司、路線才算確認。</p>
        <div className="actions">
          <button className="secondary" type="button" disabled={ocrBusy} onClick={() => cameraRef.current?.click()}>
            用相機
          </button>
          <button className="secondary" type="button" disabled={ocrBusy} onClick={() => fileRef.current?.click()}>
            選相片
          </button>
        </div>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => void onPhoto(event.target.files?.[0])}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => void onPhoto(event.target.files?.[0])}
        />
        {ocrNote && <p className="note">{ocrNote}</p>}
      </div>
      <div className="panel">
        <p className="photo-label">提前 2 站的通知</p>
        <p className="note tight">只在這個分頁看得到的時候送出。離開畫面就停止。鎖屏和背景不會送。</p>
        {notifyPerm === "default" && (
          <div className="actions">
            <button className="secondary" type="button" onClick={() => void askNotify()}>
              允許通知
            </button>
          </div>
        )}
        {notifyPerm === "granted" && <p className="note">通知已允許。提前 2 站時，這個畫面開著才會送出。</p>}
        {notifyPerm === "denied" && <p className="note">通知被拒絕。仍然會在畫面上提醒並發出聲音。</p>}
        {notifyPerm === "unsupported" && <p className="note">這部瀏覽器沒有系統通知。仍然會在畫面上提醒並發出聲音。</p>}
      </div>
      <section className="panel">
        <div className="status">
          <span>狀態</span>
          <strong>{statusLabel(matcher.status, mode)}</strong>
          <span>現在</span>
          <strong>{matcher.armed ? hereName : "—"}</strong>
          <span>下一站</span>
          <strong>{matcher.armed ? nextName : "—"}</strong>
          <span>剩餘</span>
          <strong>{remaining === null || !matcher.armed ? "—" : `${remaining} 站`}</strong>
          <span>觸發站</span>
          <strong>{line && triggerIndex !== null ? line.stations[triggerIndex].name : "—"}</strong>
          {gpsMeta && (
            <>
              <span>定位</span>
              <strong>{gpsMeta}</strong>
            </>
          )}
        </div>
        {line && destinationIndex !== null && (
          <ol className="stations">
            {line.stations.map((station, index) => (
              <li key={`${station.name}-${index}`} className={matcher.here === index ? "now" : undefined}>
                <span>{station.name}</span>
                <span>
                  {index === triggerIndex ? "前 2 站" : index === destinationIndex ? (legKind === "transfer" ? "轉車" : "目的地") : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <p className="note">
        提前 2 站。站距和平行檢查都通過的路段可以直接開始。站距短或跟別的線平行的，要先確認定位可能對錯線。地下鐵、隧道和太短的路段不能開始。地下與隧道沒有定位保證。
      </p>
      <p className="note">
        選站時要看到站名、公司、路線。甲類只表示幾何檢查通過；國土數值情報沒有標全國隧道，只有青梅線青梅以西另外標成隧道。示範播放沿折線走，不是實乘。
      </p>
      <p className="note">{ATTRIBUTION}</p>
      </>
      )}
    </main>
  );
}
