"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ATTRIBUTION,
  CATALOG,
  lineFor,
  playbackFixes,
  sameNameRows,
  searchStations,
  searchStationsExact,
  stationSearchHasMore,
  startMode,
  stationsOnPath,
  type CatalogStation,
} from "../lib/catalog";
import { applyOcrText, ticketServiceLines } from "../lib/ocr-match";
import { recognizeStationPhoto } from "../lib/recognize-photo";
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
import { firstFixTimedOut, gpsButtonState, shouldFeedMatcher } from "../lib/gps";
import { REASON_LABEL } from "../lib/grade";
import { answerAsk, initialState, nextPassedIndex, step, type AskAnswer, type MatcherState, type StepEvent } from "../lib/matcher";
import { shouldRaiseNotification } from "../lib/notify";
import { planTransfer } from "../lib/transfer";
import { sharedTransferOptions } from "../lib/transfer-options";
import { autoRouteTransferCount, planAutoTransfer, type AutoTransferRoute } from "../lib/auto-transfer";
import type { TicketJourney } from "../lib/journey";
import LineMap from "./LineMap";
import RouteFlow from "./RouteFlow";
import AutoRouteDiagram from "./AutoRouteDiagram";
import TicketJourneyPanel, { type TicketStartKind } from "./TicketJourneyPanel";
import StationMapPicker from "./StationMapPicker";
import { validateMapSelection, type MapSelection, type MapStationPoint } from "../lib/map-selection";
import {
  decideStationNow,
  stationCandidates,
  type StationGps,
  type StationNowCandidate,
  type StationNowDecision,
} from "../lib/station-now";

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
  if (trigger < 0) {
    const name = line.stations[destinationIndex]?.name ?? "目的站";
    return `下一站就是${leg === "transfer" ? "轉車站" : "目的地"}：${name}。這段太短，不能提前 2 站提醒。`;
  }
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
  const [autoRoute, setAutoRoute] = useState<AutoTransferRoute | null>(null);
  const [autoLegIndex, setAutoLegIndex] = useState(0);
  const [ocrNote, setOcrNote] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const ocrAbortRef = useRef<AbortController | null>(null);
  const [ocrExactName, setOcrExactName] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<ReturnType<typeof applyOcrText> | null>(null);
  const [stationNowBusy, setStationNowBusy] = useState(false);
  const [stationNowChoice, setStationNowChoice] = useState<Extract<StationNowDecision, { kind: "choose" }> | null>(null);
  const [activeTicketJourney, setActiveTicketJourney] = useState<TicketJourney | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapPurpose, setMapPurpose] = useState<"origin" | "destination">("destination");
  const [mapGeneral, setMapGeneral] = useState(false);
  const [mapOrigin, setMapOrigin] = useState<MapStationPoint | null>(null);
  const [mapDestination, setMapDestination] = useState<MapStationPoint | null>(null);
  const mapOriginIds = useMemo(() => mapOrigin
    ? mapOrigin.ids.filter((id) => {
        const row = CATALOG.find((station) => station.id === id);
        return !mapOrigin.line || (!!row && row.company === mapOrigin.company && row.line === mapOrigin.line);
      })
    : undefined, [mapOrigin]);
  const journeyTicket = useMemo(() => ocrResult
    ? mapOrigin && !ocrResult.departureStation ? { ...ocrResult, departureStation: mapOrigin.name } : ocrResult
    : mapOrigin ? { ...applyOcrText(""), departureStation: mapOrigin.name } : null, [ocrResult, mapOrigin]);
  const journeyPanelRef = useRef<HTMLDivElement>(null);
  const gpsFailureRef = useRef<HTMLDivElement>(null);
  const rideRef = useRef<HTMLElement>(null);
  const [notifyPerm, setNotifyPerm] = useState<NotificationPermission | "unsupported">("default");
  const [screenSaverOpen, setScreenSaverOpen] = useState(false);
  const confirmRef = useRef<HTMLElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const watchRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const matcherRef = useRef(matcher);
  const modeRef = useRef(mode);
  const coverKindRef = useRef<"gps" | "playback" | null>(null);
  const resumeGpsRef = useRef<() => void>(() => {});
  modeRef.current = mode;

  const ocrLines = ocrExactName ? ticketServiceLines(ocrResult?.trainName ?? null) : null;
  const canConfirmHere = Boolean(
    ocrResult && !ocrResult.departureStation && !ocrResult.arrivalStation && ocrExactName && !ocrBusy,
  );
  const results = useMemo(
    () => {
      if (mapDestination) return CATALOG.filter((station) => mapDestination.ids.includes(station.id));
      const rows = ocrExactName ? searchStationsExact(ocrExactName) : searchStations(query);
      const lines = ocrExactName ? ticketServiceLines(ocrResult?.trainName ?? null) : null;
      return lines ? rows.filter((station) => lines.includes(station.line)) : rows;
    },
    [ocrExactName, query, ocrResult?.trainName, mapDestination],
  );
  const autoLeg = autoRoute?.legs[autoLegIndex] ?? null;
  const plan = selected && transferOn && !autoRoute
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
  const target = !selected ? null : autoRoute ? autoLeg?.option.destination ?? null : !transferOn ? selected : plan && "target" in plan ? plan.target : null;
  const line = useMemo(() => activeTicketJourney?.line ?? (target?.pathId ? lineFor(target.pathId) : null), [activeTicketJourney, target]);
  const destinationIndex = activeTicketJourney?.destinationIndex ?? target?.lineIndex ?? null;
  const starting = activeTicketJourney?.startMode ?? (target ? startMode(target) : "blocked");
  const ticketDestinationActive = Boolean(journeyTicket && query.trim() && query.trim() === (journeyTicket.arrivalStation ?? "").trim());
  const hasUnverifiedTransfer = Boolean(!autoRoute && transferOn && plan && "target" in plan && plan.kind !== "direct");
  const canRun = (starting === "auto" || starting === "warn") && !journeyTicket;
  const manualRows = useMemo(
    () => activeTicketJourney?.rows ?? (target ? manualStations(CATALOG, target, true) : []),
    [activeTicketJourney, target],
  );
  const manualNames = manualRows.map((stop) => stop.name);
  const manualOk =
    (!!activeTicketJourney || !!target) &&
    destinationIndex !== null &&
    canManualDestination(destinationIndex, manualRows.length, LEAD);
  const canManualStart = manualOk;
  const manualOffer = Boolean(target && !activeTicketJourney && !transferOn && manualOk && (starting === "auto" || starting === "warn"));
  const legKind = autoRoute
    ? autoLegIndex < autoRoute.legs.length - 1 ? "transfer" : "destination"
    : plan?.kind === "to-transfer" || plan?.kind === "to-second-transfer" ? "transfer" : "destination";
  const rideResults = useMemo(() => searchStations(rideQuery), [rideQuery]);
  const secondResults = useMemo(() => searchStations(secondQuery), [secondQuery]);
  const transferRows = useMemo(
    () => (riding?.pathId ? stationsOnPath(riding.pathId) : []),
    [riding],
  );
  const nextRows = useMemo(() => (selected ? sameNameRows(selected.name).filter((row) =>
    !mapDestination || mapDestination.ids.includes(row.id)) : []), [selected, mapDestination]);
  const transferChoices = useMemo(() => sharedTransferOptions(riding, selected), [riding, selected]);
  const chosenTransfer = transferChoices.find((option) => option.station.id === transferStop?.id);
  const autoRoutes = useMemo(
    () => (transferOn && !autoRoute && riding && selected ? planAutoTransfer(riding, selected) : []),
    [transferOn, autoRoute, riding, selected],
  );
  const usefulAutoRoutes = useMemo(
    () => autoRoutes.filter((route) => route.totalStops > 0),
    [autoRoutes],
  );
  const recommendedAutoRoute = usefulAutoRoutes[0] ?? null;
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
    setAutoRoute(null);
    setAutoLegIndex(0);
    setActiveTicketJourney(null);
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
    const controller = new AbortController();
    const retainedDestination = mapDestination;
    ocrAbortRef.current = controller;
    setOcrBusy(true);
    setOcrProgress(0);
    setOcrResult(null);
    setStationNowChoice(null);
    setStationNowBusy(false);
    setMapOrigin(null);
    setMapGeneral(false);
    setMapOpen(false);
    setActiveTicketJourney(null);
    setQuery(retainedDestination?.name ?? "");
    setOcrExactName(null);
    setOcrNote("準備相片。相片只留在記憶體，不上傳、不儲存。");
    stopMoving();
    setMode("idle");
    setSelected(null);
    clearTransfer();
    resetMatcher();
    setBanner(null);
    try {
      const applied = await recognizeStationPhoto(file, {
        signal: controller.signal,
        onProgress: ({ stage, percent }) => {
          if (ocrAbortRef.current !== controller || controller.signal.aborted) return;
          setOcrProgress(percent);
          setOcrNote(stage);
        },
      });
      if (ocrAbortRef.current !== controller || controller.signal.aborted) return;
      setQuery(retainedDestination?.name ?? applied.query);
      setOcrExactName(retainedDestination ? null : applied.query || null);
      setOcrResult(applied);
      setSelected(retainedDestination ? null : applied.selected);
      setOcrNote(
        retainedDestination
          ? `已保留地圖落車站「${retainedDestination.name}」。請核對車票起站及這趟停站。`
          : applied.ticketKind === "fare-zone"
          ? applied.departureStation
            ? applied.fareZoneText?.includes("未讀清")
              ? "已保留金額票的上車站。區間字樣未讀清，票價不決定目的站；補落車站後會接成行程。"
              : "已保留金額票的上車站。補你要落車的站，就能繼續設定這趟提醒。"
            : "讀到金額票，但未認出上車站。請輸入或在地圖補上車站，再補落車站。"
          : applied.arrivalStation
          ? `已讀到目的站「${applied.arrivalStation}」。請核對上方車票行程及停站，確認上車後開始提醒。`
          : applied.query
            ? `只讀到獨立站名「${applied.query}」，無法判斷它是上車站還是到站；請自行確認。`
            : !applied.rawText.trim()
              ? "辨識已完成，但沒有讀到文字。請讓車票佔滿畫面、避免反光，或直接輸入目的站。"
              : "辨識已完成，但未能可靠讀到目的站。可查看下方原文核對；金額票本身可能沒有印目的站，請手動輸入。",
      );
    } catch (error) {
      if (ocrAbortRef.current !== controller) return;
      setOcrExactName(null);
      setOcrResult(null);
      setSelected(null);
      setOcrNote(controller.signal.aborted
        ? "已取消辨識。相片沒有上傳，可以重新選相片或直接輸入目的站。"
        : error instanceof Error ? error.message : "辨識失敗。相片沒有上傳。請改打字，或再試一張。");
    } finally {
      if (ocrAbortRef.current === controller) {
        ocrAbortRef.current = null;
        setOcrBusy(false);
        if (cameraRef.current) cameraRef.current.value = "";
        if (fileRef.current) fileRef.current.value = "";
      }
    }
  }

  function applyStationNow(candidate: StationNowCandidate, note: string) {
    setMapOrigin(candidate.point);
    setMapDestination(null);
    setQuery("");
    setSelected(null);
    setOcrExactName(null);
    setOcrResult(null);
    setActiveTicketJourney(null);
    setStationNowChoice(null);
    setStationNowBusy(false);
    setOcrNote(`${note} 已確認你喺「${candidate.point.name}」。請在路線圖揀落車站。`);
    clearTransfer();
    resetMatcher();
    setBanner(null);
    setBannerWarn(false);
    setMapGeneral(false);
    setMapPurpose("destination");
    setMapOpen(true);
  }

  async function confirmHereFromPhoto() {
    const name = ocrExactName?.trim();
    if (!name || stationNowBusy) return;
    setStationNowBusy(true);
    setStationNowChoice(null);

    // One physical station: no need to wait for GPS at all.
    const candidates = stationCandidates(name);
    if (candidates.length === 1) {
      const decision = decideStationNow(name, null);
      if (decision.kind === "confirmed") applyStationNow(decision.candidate, decision.note);
      else {
        setOcrNote(`讀到「${name}」，但未能確認這個站。請直接輸入或在地圖揀站。`);
        setStationNowBusy(false);
      }
      return;
    }
    if (candidates.length === 0) {
      setOcrNote(`找不到「${name}」的車站資料。請直接輸入或在地圖揀站。`);
      setStationNowBusy(false);
      return;
    }

    setOcrNote(`同名站有多個，正在用定位排最近的一個；定位失敗仍會列出全部同名站。`);
    const gps = await new Promise<StationGps | null>((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      let settled = false;
      const done = (value: StationGps | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const timer = window.setTimeout(() => done(null), 16_000);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          window.clearTimeout(timer);
          done({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracyM: position.coords.accuracy,
          });
        },
        () => {
          window.clearTimeout(timer);
          done(null);
        },
        { enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 },
      );
    });

    const decision = decideStationNow(name, gps);
    if (decision.kind === "confirmed") {
      applyStationNow(decision.candidate, decision.note);
      return;
    }
    if (decision.kind === "choose") {
      setStationNowChoice(decision);
      setOcrNote(decision.note);
      setStationNowBusy(false);
      return;
    }
    setOcrNote(`找不到「${name}」的車站資料。請直接輸入或在地圖揀站。`);
    setStationNowBusy(false);
  }

  useEffect(() => {
    if (!("Notification" in window)) {
      setNotifyPerm("unsupported");
      return;
    }
    setNotifyPerm(Notification.permission);
  }, []);

  useEffect(() => () => {
    ocrAbortRef.current?.abort();
    ocrAbortRef.current = null;
  }, []);

  useEffect(() => {
    if (!ocrResult && !mapDestination && !mapOrigin) return;
    const frame = window.requestAnimationFrame(() => journeyPanelRef.current?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [ocrResult, mapDestination, mapOrigin]);

  useEffect(() => {
    if (mode !== "idle" && mode === "gps") {
      window.requestAnimationFrame(() => rideRef.current?.scrollIntoView({ block: "start" }));
    }
  }, [mode]);

  useEffect(() => {
    if (mode === "idle" && bannerWarn && banner && activeTicketJourney) {
      window.requestAnimationFrame(() => gpsFailureRef.current?.scrollIntoView({ block: "center" }));
    }
  }, [mode, bannerWarn, banner, activeTicketJourney]);

  function openMap(purpose: "origin" | "destination" = "destination") {
    setMapPurpose(purpose);
    setMapOpen(true);
  }

  function applyMapSelection(selection: MapSelection) {
    stopMoving();
    setMode("idle");
    setMapGeneral(false);
    setStationNowChoice(null);
    setStationNowBusy(false);
    if (!ocrResult?.departureStation || selection.origin?.name === ocrResult.departureStation) setMapOrigin(selection.origin);
    setMapDestination(selection.destination);
    setQuery(selection.destination.name);
    setOcrExactName(null);
    setOcrNote(null);
    setActiveTicketJourney(null);
    setSelected(null);
    clearTransfer();
    resetMatcher();
    setBanner(null);
    setMapOpen(false);
  }

  // Standalone map / preserved advanced line-browser compatibility; the main entrance stays on-page.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("railmap_apply") !== "1") return;
    try {
      const raw = sessionStorage.getItem("jtr.mapSelection");
      sessionStorage.removeItem("jtr.mapSelection");
      let selection = raw ? validateMapSelection(JSON.parse(raw)) : null;
      const legacy = sessionStorage.getItem("railmap.destinationCandidate");
      sessionStorage.removeItem("railmap.destinationCandidate");
      if (!selection && legacy) {
        const candidate = JSON.parse(legacy);
        const matches = CATALOG.filter((row) => row.name === candidate?.name && row.company === candidate?.company && row.line === candidate?.line);
        const row = matches.length === 1 ? matches[0] : null;
        const point = row?.pathId && row.lineIndex !== null ? lineFor(row.pathId)?.stations[row.lineIndex] : null;
        if (row && point) selection = validateMapSelection({ origin: null, destination: { id: row.id, name: row.name, lat: point.lat, lng: point.lng, ids: [row.id] } });
      }
      if (selection) applyMapSelection(selection);
    } catch { /* Unavailable storage does not prevent the same-page picker. */ }
    window.history.replaceState({}, "", window.location.pathname);
    // This runs once when the standalone map returns, before any OCR journey is entered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function unlockAudio() {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!audioRef.current) audioRef.current = new AudioCtx();
      void audioRef.current.resume().catch(() => {});
    } catch { /* Optional audio must never prevent the reminder from starting. */ }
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
    if ("vibrate" in navigator) navigator.vibrate([250, 100, 250]);
  }

  function raiseNotification(text: string) {
    const permission = "Notification" in window ? Notification.permission : "unsupported";
    if (!shouldRaiseNotification({ permission, visible: document.visibilityState === "visible", formal: true })) return;
    try { new Notification("終點前提醒", { body: text }); } catch {
      // Some mobile browsers only allow service-worker notifications. The visible alert/audio remain.
    }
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
    } else if (event.reversed) {
      setBanner("GPS 顯示你正沿相反方向移動。如果列車真的走反方向，請核對上車站及目的站；如果只是定位漂移，可以繼續。");
      setBannerWarn(true);
    } else if (event.recovered) {
      setBanner("GPS 已回復順行方向，會繼續按這條線的站序推算。");
      setBannerWarn(false);
    } else if (event.inferred > 0) {
      setBanner(`GPS 顯示已前進，按行駛方向推算已過 ${event.inferred} 個中間站。`);
      setBannerWarn(false);
    }
  }

  function resetMatcher(confirmedOrigin = false) {
    const fresh = initialState();
    if (confirmedOrigin) {
      fresh.here = 0;
      fresh.frontier = 0;
      // User confirmed boarding, not a GPS fix: do not fabricate lastGood or arm the matcher.
    }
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
    let active = true;
    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
    const releaseWakeLock = () => {
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) void lock.release().catch(() => {});
    };
    const requestWakeLock = async () => {
      if (!active || !("wakeLock" in navigator) || wakeLockRef.current) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (!active) {
          await lock.release();
          return;
        }
        wakeLockRef.current = lock;
        lock.addEventListener("release", () => {
          if (wakeLockRef.current === lock) wakeLockRef.current = null;
        });
      } catch {
        // Wake Lock is optional; GPS and the visible reminder remain usable.
      }
    };
    if (mode !== "gps") {
      setScreenSaverOpen(false);
      releaseWakeLock();
      return;
    }
    const scheduleScreenSaver = () => {
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => setScreenSaverOpen(true), 45_000);
    };
    const onActivity = () => {
      setScreenSaverOpen(false);
      scheduleScreenSaver();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
      else releaseWakeLock();
    };
    document.addEventListener("pointerdown", onActivity);
    document.addEventListener("keydown", onActivity);
    document.addEventListener("wheel", onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    void requestWakeLock();
    scheduleScreenSaver();
    return () => {
      active = false;
      clearIdleTimer();
      document.removeEventListener("pointerdown", onActivity);
      document.removeEventListener("keydown", onActivity);
      document.removeEventListener("wheel", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      releaseWakeLock();
    };
  }, [mode]);

  useEffect(() => {
    if (!selected) return;
    confirmRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  function startPlayback(
    prepared?: TicketJourney,
    explicit?: { line: LineGeom; dest: number; leg: "transfer" | "destination" },
  ) {
    const active = explicit?.line ?? prepared?.line ?? line;
    const dest = explicit?.dest ?? prepared?.destinationIndex ?? destinationIndex;
    const leg = explicit?.leg ?? (prepared ? "destination" : legKind);
    if (!active || dest === null || dest < 0) return;
    unlockAudio();
    stopMoving();
    setHiddenNote(null);
    setBanner(null);
    setGpsMeta(null);
    resetMatcher(Boolean(explicit ?? prepared ?? activeTicketJourney));
    setCover(null);
    coverKindRef.current = "playback";
    setMode("playback");
    if (dest < LEAD) {
      setBanner(`下一站就是${leg === "transfer" ? "轉車站" : "目的地"}：${active.stations[dest].name}。這段太短，不能提前 2 站提醒。`);
      setBannerWarn(true);
    }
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
      ingest(active, dest, leg, fix, fix.atMs);
    }, tick);
  }

  function beginWatch(resume: boolean, prepared?: TicketJourney) {
    const active = prepared?.line ?? lineRef.current;
    const dest = prepared?.destinationIndex ?? destRef.current;
    const leg = prepared ? "destination" : legRef.current;
    if (!active || dest === null || dest < 0) return;
    stopMoving();
    setHiddenNote(null);
    setGpsMeta(null);
    if (!resume) {
      setBanner(null);
      resetMatcher(Boolean(prepared ?? activeTicketJourney));
      setCover(null);
    }
    if (!navigator.geolocation) {
      setBanner("這部瀏覽器沒有定位。已保留這趟行程，可改用手動報站。");
      setBannerWarn(true);
      return;
    }
    unlockAudio();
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
    if (dest < LEAD) {
      setBanner(`下一站就是${leg === "transfer" ? "轉車站" : "目的地"}：${active.stations[dest].name}。這段太短，不能提前 2 站提醒。`);
      setBannerWarn(true);
    }
    const session = sessionRef.current;
    const startedAt = Date.now();
    let receivedFix = false;
    timerRef.current = window.setInterval(() => {
      if (session !== sessionRef.current) return;
      if (firstFixTimedOut(startedAt, Date.now(), receivedFix)) {
        failWatch(session, resume, "等候定位逾時，未能確認列車位置。已保留這趟行程，可改用手動報站。", true);
        return;
      }
      if (!shouldFeedMatcher(document.visibilityState)) return;
      commit(step(matcherRef.current, { nowMs: Date.now() }, active, dest, LEAD), active, dest, leg);
    }, 1000);
    try {
      watchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (session !== sessionRef.current) return;
          receivedFix = true;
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
          failWatch(session, resume, "定位被拒絕或失敗。已保留這趟行程，可改用手動報站。", true);
        },
        { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 },
      );
    } catch (error) {
      failWatch(session, resume, `定位啟動失敗${error instanceof Error ? `：${error.message}` : "。"} 已保留這趟行程，可改用手動報站。`, true);
    }
  }

  function failWatch(session: number, resume: boolean, message: string, clearGpsMeta: boolean) {
    if (session !== sessionRef.current) return;
    setBanner(message);
    setBannerWarn(true);
    stopMoving();
    if (clearGpsMeta) setGpsMeta(null);
    if (resume && coverKindRef.current === "gps") {
      modeRef.current = "cover";
      setMode("cover");
      return;
    }
    setCover(null);
    coverKindRef.current = null;
    modeRef.current = "idle";
    setMode("idle");
  }

  function startGps() {
    beginWatch(false);
  }

  function resetManual() {
    manualLatch.current = { latched: false, arrived: false };
    setManualHere(null);
    setConfirmed(null);
  }

  function startManual(prepared?: TicketJourney, preparedLeg: "transfer" | "destination" = "destination") {
    if (!prepared && !canManualStart) return;
    const previous = prepared === activeTicketJourney ? matcherRef.current : null;
    const resumeHere = previous?.lastGood ? heldStationIndex(previous) : null;
    stopMoving();
    resetManual();
    resetMatcher();
    if (prepared) {
      setManualHere(resumeHere ?? 0);
      setConfirmed({ index: resumeHere ?? 0, atMs: Date.now() });
      manualLatch.current = { latched: Boolean(previous?.lastGood && previous.formalLatched), arrived: Boolean(previous?.lastGood && previous.arrived) };
    }
    setBanner(null);
    setBannerWarn(false);
    unlockAudio();
    modeRef.current = "manual";
    setMode("manual");
    if (prepared && prepared.triggerIndex < 0) {
      setBanner(`下一站就是${preparedLeg === "transfer" ? "轉車站" : "目的地"}：${prepared.line.stations[prepared.destinationIndex].name}。這段太短，不能提前 2 站提醒。`);
      setBannerWarn(true);
    }
    if (prepared?.triggerIndex === 0 && !manualLatch.current.latched && !manualLatch.current.arrived) {
      const text = formalText(prepared.line, prepared.destinationIndex, preparedLeg);
      manualLatch.current.latched = true;
      setBanner(text);
      sound();
      raiseNotification(text);
    }
  }

  function startTicketJourney(journey: TicketJourney, kind: TicketStartKind) {
    if (kind === "gps" && journey.startMode === "blocked") return;
    stopMoving();
    clearTransfer();
    setSelected(journey.option.destination);
    setActiveTicketJourney(journey);
    setBanner(null);
    setHiddenNote(null);
    lineRef.current = journey.line;
    destRef.current = journey.destinationIndex;
    legRef.current = "destination";
    if (kind === "gps") beginWatch(false, journey);
    else if (kind === "manual") startManual(journey);
    else startPlayback(journey);
  }

  function discardTicket() {
    const keptStation = selected ?? (mapDestination
      ? CATALOG.find((station) => mapDestination.ids.includes(station.id) &&
          (!mapDestination.line || (station.company === mapDestination.company && station.line === mapDestination.line)))
        ?? CATALOG.find((station) => mapDestination.ids.includes(station.id)) ?? null
      : null);
    stopMoving();
    setMode("idle");
    setActiveTicketJourney(null);
    setOcrResult(null);
    setOcrNote(null);
    setOcrExactName(null);
    setStationNowChoice(null);
    setStationNowBusy(false);
    setMapOrigin(null);
    setMapGeneral(true);
    setSelected(keptStation);
    clearTransfer();
    resetMatcher();
  }

  function rowFromMapPoint(point: MapStationPoint | null): CatalogStation | null {
    if (!point) return null;
    return CATALOG.find((station) => point.ids.includes(station.id) &&
        (!point.line || (station.company === point.company && station.line === point.line)))
      ?? CATALOG.find((station) => point.ids.includes(station.id))
      ?? null;
  }

  function applyAutoRoute(route: AutoTransferRoute) {
    stopMoving();
    setMode("idle");
    setAutoRoute(route);
    setAutoLegIndex(0);
    setActiveTicketJourney(route.legs[0] ?? null);
    setRiding(route.legs[0]?.option.origin ?? route.origin);
    setTransferStop(null);
    setNextLeg(null);
    setChanged(false);
    setSecondOn(false);
    setSecondRiding(null);
    setSecondStop(null);
    setChangedAgain(false);
    resetMatcher();
    setBanner(null);
  }

  function advanceAutoLeg() {
    if (!autoRoute) return;
    const nextIndex = autoLegIndex + 1;
    const next = autoRoute.legs[nextIndex];
    if (!next) return;
    const wasRunning = mode === "gps" || mode === "playback" || mode === "manual";
    const wasMode = mode;
    stopMoving();
    setMode("idle");
    setAutoLegIndex(nextIndex);
    setActiveTicketJourney(next);
    setRiding(next.option.origin);
    resetMatcher();
    setBanner(null);
    lineRef.current = next.line;
    destRef.current = next.destinationIndex;
    legRef.current = nextIndex < autoRoute.legs.length - 1 ? "transfer" : "destination";
    if (!wasRunning) return;
    if (wasMode === "gps") beginWatch(false);
    else if (wasMode === "manual") startManual(next, nextIndex < autoRoute.legs.length - 1 ? "transfer" : "destination");
    else startPlayback(undefined, {
      line: next.line,
      dest: next.destinationIndex,
      leg: nextIndex < autoRoute.legs.length - 1 ? "transfer" : "destination",
    });
  }

  function resetTrip() {
    if ((mode === "gps" || mode === "manual" || (mode === "cover" && cover?.kind === "gps")) &&
      !window.confirm("停止這趟提醒並清除已輸入內容？")) return;

    const pendingOcr = ocrAbortRef.current;
    ocrAbortRef.current = null;
    pendingOcr?.abort();
    stopMoving();
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const wakeLock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (wakeLock) void wakeLock.release().catch(() => {});

    modeRef.current = "idle";
    coverKindRef.current = null;
    setMode("idle");
    setQuery("");
    setSelected(null);
    setRideQuery("");
    setActiveTicketJourney(null);
    setOcrResult(null);
    setMapOpen(false);
    setMapGeneral(false);
    setMapPurpose("destination");
    setMapOrigin(null);
    setMapDestination(null);
    setOcrExactName(null);
    setOcrNote(null);
    setStationNowChoice(null);
    setStationNowBusy(false);
    setOcrBusy(false);
    setOcrProgress(0);
    setBanner(null);
    setBannerWarn(false);
    setHiddenNote(null);
    setGpsMeta(null);
    setCover(null);
    setCoverNow(0);
    setScreenSaverOpen(false);
    clearTransfer();
    resetManual();
    resetMatcher();
    setClockNow(Date.now());
    if (cameraRef.current) cameraRef.current.value = "";
    if (fileRef.current) fileRef.current.value = "";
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
  const mapHere = mode === "manual" ? manualHere : matcher.here;
  const mapNext = mode === "manual" ? manualHere !== null && destinationIndex !== null && manualHere < destinationIndex ? manualHere + 1 : null : nextIndex;
  const mapChainage = mode === "manual" ? null : matcher.lastGood?.c ?? null;
  const coverView =
    !activeTicketJourney && mode === "cover" && cover && line && cover.heldIndex !== null && destinationIndex !== null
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
  const remainGaps = activeTicketJourney ? null : mode === "manual" ? manualNames.slice(0, -1).map(() => STATION_GAP_SECONDS) : (line?.gapSeconds ?? null);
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
  const hasTripData = Boolean(
    query.trim() || selected || activeTicketJourney || ocrResult || mapOrigin || mapDestination || ocrBusy || ocrNote ||
    transferOn || riding || transferStop || nextLeg || secondRiding || secondStop ||
    mode !== "idle" || banner || hiddenNote,
  );

  return (
    <main className="app">
      {mode !== "idle" && (
        <section className="ride" data-ride="on" data-manual={mode === "manual" ? "on" : undefined} ref={rideRef}>
          <div className="ride-toolbar">
            <strong>{mode === "gps" ? "定位提醒中" : mode === "manual" ? "手動報站中" : mode === "playback" ? "示範播放" : "行程暫停"}</strong>
            {(mode === "gps" || mode === "playback") && (
              <span className="ride-direction" data-direction={matcher.direction}>
                方向：{matcher.direction === "forward" ? "順行" : matcher.direction === "reverse" ? "逆行" : "未確定"}
              </span>
            )}
            <button className="ride-reset" type="button" onClick={resetTrip}>重置</button>
          </div>
          {mode === "playback" && <p className="manual-note">示範行程，不是列車實際位置</p>}
          {mode === "gps" && !gpsMeta && <p className="manual-note" role="status" aria-live="polite" data-gps-waiting="on">正在等候定位，尚未確認列車位置。</p>}
          {activeTicketJourney && <p className="ride-journey" data-active-journey="on">{activeTicketJourney.option.origin.name} → {activeTicketJourney.option.destination.name}{activeTicketJourney.option.serviceName ? ` · ${activeTicketJourney.option.serviceName}` : ""}<br />{activeTicketJourney.triggerIndex >= 0 ? `在${activeTicketJourney.line.stations[activeTicketJourney.triggerIndex].name}提醒你準備落車` : `下一站就是${activeTicketJourney.option.destination.name}`}</p>}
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
          <p className="ride-source" data-train-source={activeTicketJourney ? mode === "manual" ? "manual" : mode === "playback" ? "demo" : "foreground-gps" : usingTimetable ? "timetable" : "estimate"}>
            {activeTicketJourney ? `${ocrResult?.arrivalTime ? `票面到站時間 ${ocrResult.arrivalTime}（日本時間），不是實時到站預測。` : "本票沒有逐站班表，不顯示虛構倒數。"}位置以${mode === "manual" ? "你手動報站" : mode === "playback" ? "示範資料" : "前景 GPS"}為準。` : usingTimetable && published ? `${TIMETABLE_NOTE}${published.company}，${published.license}。` : ESTIMATE_NOTE}
          </p>
          {mode === "cover" && cover && (
            <div className="cover" data-cover="on" data-cover-held={coverView?.heldName ?? ""}>
              <p className="cover-kicker">定位已停</p>
              <p className="cover-held">{coverView?.heldName || (cover.heldIndex !== null ? line?.stations[cover.heldIndex]?.name : null) || "尚未確認車站"}</p>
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
                here={mapHere}
                nextIndex={mapNext}
                destinationIndex={destinationIndex}
                chainage={mapChainage}
              />
              <RouteFlow
                line={line}
                here={mapHere}
                nextIndex={mapNext}
                destinationIndex={destinationIndex}
                chainage={mapChainage}
                frontier={mode === "manual" ? manualHere : matcher.frontier}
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
        <div className="top-heading">
          <div>
            <p className="kicker">畫面保持開啟</p>
            <h1>終點前提醒</h1>
          </div>
          {hasTripData && <button className="top-reset" type="button" onClick={resetTrip}>重新試</button>}
        </div>
        <p>輸入目的站，或拍車票帶入行程。</p>
        <div className="top-scan-actions">
          <button className="secondary" type="button" disabled={ocrBusy} onClick={() => cameraRef.current?.click()}>拍車票</button>
          <button className="secondary" type="button" disabled={ocrBusy} onClick={() => fileRef.current?.click()}>選相片</button>
          {ocrBusy && <button className="stop" type="button" onClick={() => ocrAbortRef.current?.abort()}>取消辨識</button>}
        </div>
        <div className="map-actions">
          <button className="map-launcher" data-line-picker-open="on" type="button" disabled={ocrBusy} onClick={() => openMap("origin")}>沿線揀站</button>
          <button className="map-launcher secondary" data-map-open="on" type="button" disabled={ocrBusy} onClick={() => openMap()}>地圖自由揀站</button>
        </div>
        <p className="map-actions-note">沿線揀站：先揀上車站，再從該線車站清單揀落車站。</p>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(event) => void onPhoto(event.target.files?.[0])} />
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void onPhoto(event.target.files?.[0])} />
        {ocrNote && <p className="note ocr-status" role="status" aria-live="polite">{ocrNote}</p>}
        {ocrBusy && <div className="ocr-progress"><progress aria-label="車票辨識進度" max={100} value={ocrProgress} /><span>{ocrProgress}%</span></div>}
      </header>
      {canConfirmHere && !stationNowChoice && (
        <section className="panel station-now-panel" data-station-now="offer">
          <p className="photo-label">相片讀到「{ocrExactName}」</p>
          <p className="note tight">如果呢個係你而家所在嘅站，按一下用定位確認；如果係落車站，下面已幫你填好，可直接核對。只有一個同名站會即時確認；多個同名站會排最近，唔確定就列出畀你揀。</p>
          <div className="actions">
            <button className="action primary" type="button" data-station-now-button="on" disabled={stationNowBusy} onClick={() => void confirmHereFromPhoto()}>
              {stationNowBusy ? "用定位核對中..." : "我而家喺呢站，用定位確認"}
            </button>
          </div>
        </section>
      )}
      {stationNowChoice && (
        <section className="panel station-now-panel" data-station-now="choose">
          <p className="photo-label">同名站有多個，請揀你而家嗰個</p>
          <p className="note tight">{stationNowChoice.note}</p>
          <div className="actions">
            {stationNowChoice.candidates.map((candidate) => (
              <button
                key={candidate.point.id}
                className="result"
                type="button"
                data-station-now-candidate={candidate.point.name}
                onClick={() => applyStationNow(candidate, `你揀咗「${candidate.point.name}」。`)}
              >
                {candidate.point.name}・{candidate.company} {candidate.line}
                {candidate.distanceM !== null ? `・約 ${Math.round(candidate.distanceM)} 米` : ""}
              </button>
            ))}
          </div>
        </section>
      )}
      {journeyTicket && <div ref={journeyPanelRef}><TicketJourneyPanel ticket={journeyTicket} destination={query} source={ocrResult ? "ticket" : "map"} originIds={mapOriginIds} destinationIds={mapDestination?.ids} onDestinationChange={(value) => {
        setQuery(value);
        setMapDestination(null);
        setOcrExactName(null);
        setActiveTicketJourney(null);
        setOcrNote(null);
        setSelected(null);
        clearTransfer();
      }} onChooseOrigin={() => openMap(mapDestination ? "origin" : "destination")} onChooseDestination={() => openMap()} onStart={startTicketJourney} onDiscard={discardTicket} onTransfer={() => {
        const origin = rowFromMapPoint(mapOrigin)
          ?? (journeyTicket?.departureStation ? searchStationsExact(journeyTicket.departureStation)[0] ?? null : null);
        discardTicket();
        setTransferOn(true);
        if (origin) {
          setRiding(origin);
          setRideQuery("");
        }
      }} /></div>}
      {mapDestination && !journeyTicket && !mapGeneral && <div ref={journeyPanelRef}>
        <section className="panel ticket-journey" data-map-next="origin">
          <p className="photo-label">下一步：補上車站</p>
          <h2 className="journey-route">落車站：{mapDestination.name}</h2>
          <p className="note tight">還欠你在哪一站上車，揀好後即可核對停站及開始提醒。</p>
          <div className="actions">
            <button className="action primary" data-map-choose-origin="on" type="button" disabled={ocrBusy} onClick={() => openMap("origin")}>在地圖揀上車站</button>
            <button className="secondary" type="button" disabled={ocrBusy} onClick={() => cameraRef.current?.click()}>拍車票帶入起站</button>
            <button className="secondary" type="button" disabled={ocrBusy} onClick={() => fileRef.current?.click()}>選車票相片</button>
          </div>
          <button className="secondary" type="button" onClick={() => openMap()}>更改落車站</button>
          <details className="app-details"><summary>其他設定方式</summary><button className="secondary" type="button" onClick={discardTicket}>保留落車站，改用一般／轉乘設定</button></details>
        </section>
      </div>}
      {activeTicketJourney && <div className="panel" ref={gpsFailureRef}>
        {mode === "idle" && bannerWarn && banner && <p className="ride-alert warn" role="alert" aria-live="assertive" data-gps-failure="on">{banner}</p>}
        <button className="secondary" type="button" onClick={() => startManual(activeTicketJourney, legKind)}>繼續已設定行程：手動報站</button>
      </div>}
      <div className="panel">
        <label className="field">
          {journeyTicket?.departureStation ? `落車站（上車站已保留：${journeyTicket.departureStation}）` : "目的站"}
          <input
            data-destination-input="on"
            value={query}
            disabled={ocrBusy}
            placeholder="例如 青梅 或 新宿"
            onChange={(event) => {
              setQuery(event.target.value);
              setMapDestination(null);
              setOcrExactName(null);
              setActiveTicketJourney(null);
              setOcrNote(null);
              setSelected(null);
              clearTransfer();
            }}
          />
        </label>
        {mapDestination && mapGeneral && <p className="note tight">已保留地圖落車站「{mapDestination.name}」，起站／車票行程已解除。請核對並選你乘坐的路線。</p>}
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
      {manualOffer && (
        <div className="actions tight">
          <button className="secondary" type="button" onClick={() => startManual()}>
            不用定位，手動報站
          </button>
        </div>
      )}
      {target && starting === "blocked" && target.grade === "C" && isManualReason(target.reason) && canManualStart && (
        <div className="panel" data-manual="offer">
          <p className="note">{MANUAL_NOTE}</p>
          <div className="actions tight">
            <button className="action primary" type="button" data-manual="start" onClick={() => startManual()}>
              開始手動行程
            </button>
          </div>
        </div>
      )}
      {target && starting === "blocked" && target.grade === "C" && isManualReason(target.reason) && !manualOk && (
        <p className="note">這段不用定位。這站往回數不到 2 站，不能提前 2 站提醒。</p>
      )}
      {target && starting === "blocked" && target.grade === "C" && isManualReason(target.reason) && manualOk && hasUnverifiedTransfer && (
        <p className="note">轉乘位置未經程式驗證；仍可開始，請自行核對下一段路線。</p>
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
          <p className="note tight">不需要再確認；仍可開始，如定位報錯站請改用手動報站。</p>
        </div>
      )}
      {(!mapDestination || mapGeneral) && !ticketDestinationActive && <div className="results">
        {results.map((station) => (
          <button
            key={station.id}
            data-station-id={station.id}
            className={selected?.id === station.id ? "result active" : "result"}
            onClick={() => {
              stopMoving();
              setMode("idle");
              setActiveTicketJourney(null);
              setSelected(station);
              if (journeyTicket) setQuery(station.name);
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
      </div>}
      {query.trim() !== "" && results.length === 0 && (
        <p className="note">
          {ocrExactName ? `目錄沒有與票面「${ocrExactName}」完全相同${ocrLines ? "且符合票面列車路線" : ""}的站；不以模糊結果代替。` : "沒有這個站名。"}
        </p>
      )}
      {ocrLines && <p className="note">票面列車「{ocrResult?.trainName}」已將候選收窄至東海道／山陽新幹線；仍要你點選核對，不會自動啟動。</p>}
      {ocrExactName && results.length > 1 && !ticketDestinationActive && (
        <p className="note">目錄中有 {results.length} 筆完全同名站，請核對公司與路線；程式不會替你猜其中一筆。</p>
      )}
      {!ocrExactName && stationSearchHasMore(query) && (
        <p className="note">結果超過 40 筆，目前只顯示前 40 筆。請輸入更完整的站名，避免漏看候選。</p>
      )}
      {selected && !transferOn && !activeTicketJourney && (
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
            轉線（目的站不在這條線上）
          </button>
        </div>
      )}
      </>
      )}
      {selected && transferOn && (
        <section className="panel">
          <p className="photo-label">最多轉兩次</p>
          <p className="note tight">由你揀的上車站自動搜尋 0–2 次轉車路線；也可以下面手動選轉車站。</p>
          {hasUnverifiedTransfer && (
            <p className="note tight">轉乘位置未經程式驗證；仍可開始，請自行核對下一段路線。</p>
          )}
          {!autoRoute && !changed && !transferStop && riding && selected && recommendedAutoRoute && (
            <div className="panel auto-route-picker" data-auto-route="options">
              <div className="auto-route-heading">
                <p className="photo-label">推薦路線</p>
                <span className="auto-route-summary-pill">
                  {autoRouteTransferCount(recommendedAutoRoute) === 0 ? "直達" : `轉 ${autoRouteTransferCount(recommendedAutoRoute)} 次`}
                </span>
              </div>
              <p className="auto-route-title">{riding.name} → {selected.name}</p>
              <AutoRouteDiagram route={recommendedAutoRoute} />
              <button
                className="action primary auto-route-apply"
                type="button"
                data-auto-route="0"
                onClick={() => applyAutoRoute(recommendedAutoRoute)}
              >
                用這條路線
              </button>
              {!recommendedAutoRoute.alertable && (
                <p className="note tight">有路段太短，未能提前 2 站提醒。</p>
              )}
              {usefulAutoRoutes.length > 1 && (
                <details className="auto-route-others">
                  <summary>其他路線（{usefulAutoRoutes.length - 1}）</summary>
                  <div className="results">
                    {usefulAutoRoutes.slice(1).map((route, index) => (
                      <button
                        key={route.key}
                        className="result"
                        type="button"
                        data-auto-route={index + 1}
                        onClick={() => applyAutoRoute(route)}
                      >
                        <strong>{autoRouteTransferCount(route) === 0 ? "直達" : `轉 ${autoRouteTransferCount(route)} 次`}</strong>
                        <small>
                          {route.totalStops} 站
                          {route.walkingM > 0 ? ` · 步行約 ${Math.round(route.walkingM)} 米` : ""}
                        </small>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
          {!autoRoute && !changed && !transferStop && riding && selected && !recommendedAutoRoute && (
            <p className="note" data-auto-route="none">找不到有車程的 0–2 次轉車路線。可在下面手動選轉車站。</p>
          )}
          {autoRoute && (
            <div className="panel auto-route-active" data-auto-route="active">
              <div className="auto-route-heading">
                <p className="photo-label">推薦路線</p>
                <span className="auto-route-summary-pill">
                  {autoRouteTransferCount(autoRoute) === 0 ? "直達" : `轉 ${autoRouteTransferCount(autoRoute)} 次`}
                </span>
              </div>
              <p className="auto-route-title">{autoRoute.origin.name} → {autoRoute.destination.name}</p>
              <AutoRouteDiagram route={autoRoute} activeLegIndex={autoLegIndex} />
              {autoLeg ? (
                <p className="note tight auto-route-current" data-auto-route="current">
                  現在第 {autoLegIndex + 1}/{autoRoute.legs.length} 段：
                  {autoLeg.option.origin.line}，{autoLeg.option.origin.name} → {autoLeg.option.destination.name}。
                  {autoLegIndex < autoRoute.legs.length - 1 ? "到站前 2 站提醒轉車。" : "到站前 2 站提醒落車。"}
                  {autoLeg.destinationIndex < 2 ? "這一段太短，未能提前 2 站提醒。" : ""}
                </p>
              ) : (
                <p className="note tight auto-route-current" data-auto-route="current">這條路線只需步行，沒有可提醒的車程。</p>
              )}
              {autoLegIndex < autoRoute.legs.length - 1 && (
                <button
                  className="action primary auto-route-next"
                  type="button"
                  data-auto-route="next"
                  onClick={advanceAutoLeg}
                >
                  我已轉車，繼續下一段
                </button>
              )}
              <button
                className="secondary"
                type="button"
                data-auto-route="clear"
                onClick={() => {
                  stopMoving();
                  setMode("idle");
                  clearTransfer();
                }}
              >
                取消自動路線
              </button>
            </div>
          )}
          {!autoRoute && !changed && !riding && (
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
                    className="result"
                    type="button"
                    onClick={() => {
                      stopMoving();
                      setMode("idle");
                      setRiding(station);
                      setTransferStop(null);
                      setNextLeg(null);
                      setSecondOn(false);
                      setSecondRiding(null);
                      setSecondStop(null);
                      setChangedAgain(false);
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
          {!autoRoute && !changed && riding && (
            <div className="actions tight" data-transfer-current="on">
              <p className="note tight">現在這條線：{riding.company} · {riding.line}</p>
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  stopMoving();
                  setMode("idle");
                  setRiding(null);
                  setTransferStop(null);
                  setNextLeg(null);
                  resetMatcher();
                  setBanner(null);
                }}
              >
                改現在這條線
              </button>
            </div>
          )}
          {plan?.kind === "direct" && <p className="note">目的站就在這條線上，不用轉車。</p>}
          {plan?.kind === "need-transfer" && riding && !riding.pathId && (
            <p className="note">{REASON_LABEL[riding.reason]}。這條線不能用來提醒轉車。</p>
          )}
          {plan?.kind === "need-transfer" && riding?.pathId && (
            <>
              <details open={autoRoutes.length === 0}>
                <summary>手動選轉車站（可選）</summary>
              {transferChoices.length > 0 && (
                <div className="panel" data-auto-transfer="options">
                  <p className="photo-label">自動接駁轉線站</p>
                  <p className="note tight">
                    這條線與「{selected.line}」有 {transferChoices.length} 個交會站。點一個，會自動接好第二段；到轉車站前照樣提前 2 站提醒。
                  </p>
                  <div className="results">
                    {transferChoices.map((option) => (
                      <button
                        key={option.station.id}
                        className="result"
                        type="button"
                        data-auto-transfer={option.station.name}
                        onClick={() => {
                          stopMoving();
                          setMode("idle");
                          setTransferStop(option.station);
                          setNextLeg(option.next);
                          resetMatcher();
                          setBanner(null);
                        }}
                      >
                        {option.station.name} 轉 {selected.line}
                        <small>
                          {option.station.company} · {option.station.line} → {selected.company} · {selected.line}
                        </small>
                        {option.distanceM > 0 && <small>步行約 {Math.round(option.distanceM)} 米</small>}
                        {!option.alertable && <small>這站太近線頭，不能提前 2 站提醒。</small>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {transferChoices.length === 0 && (
                <p className="note" data-auto-transfer="none">這條線與「{selected.line}」沒有交會站。請先在上面選你乘坐的落車線；如果目的站就在這條線上，直接按「目的站就在這條線上」。</p>
              )}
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
                      setNextLeg(null);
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
              </details>
            </>
          )}
          {plan?.kind === "to-transfer" && (
            <>
              {nextLeg && transferStop && (
                <p className="note" data-auto-transfer="ready">
                  已自動接好：在 {transferStop.name} 轉 {nextLeg.line}，目的地 {nextLeg.name}。
                  {chosenTransfer?.alertable ? "到轉車站前 2 站會提醒。" : "轉車站太近線頭，沒有提前 2 站提醒。"}
                </p>
              )}
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  stopMoving();
                  setMode("idle");
                  setChanged(true);
                  resetMatcher();
                  setBanner(null);
                }}
              >
                我已轉車
              </button>
            </>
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
                      if (!mapDestination || mapDestination.ids.includes(station.id)) setNextLeg(station);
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
                      if (!mapDestination || mapDestination.ids.includes(station.id)) setNextLeg(station);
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
      <div className={`dock${mode === "idle" && (journeyTicket || (mapDestination && !mapGeneral)) ? " setup" : ""}`}>
        {mode === "idle" && (journeyTicket || (mapDestination && !mapGeneral)) ? <>
          <button className="action primary" data-journey-continue="on" type="button" disabled={ocrBusy} onClick={() => {
            if (!journeyTicket) openMap("origin");
            else {
              const panel = journeyPanelRef.current;
              const next = panel?.querySelector<HTMLElement>("[data-journey-required]") ?? panel?.querySelector<HTMLElement>('[data-ticket-start][data-start-ready="true"]') ?? panel;
              next?.scrollIntoView({ block: "center" });
            }
          }}>{journeyTicket ? "繼續設定／開始提醒" : "下一步：揀上車站"}</button>
        </> : <>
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
        </>}
        <div className="dock-row">
          {!(mode === "idle" && (journeyTicket || (mapDestination && !mapGeneral))) && <button className="secondary" type="button" disabled={mode !== "idle" || !canRun} onClick={() => startPlayback()}>
            播放示範
          </button>}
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
      {(mode === "gps" || mode === "playback") && matcher.status === "ask" && passName && (
        <div className="banner warn" data-ask="open">
          <p>定位有空白或與進度不符，請核對目前站。不猜你已過了哪一站。</p>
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
      {mode === "idle" && banner && !(activeTicketJourney && bannerWarn) && <div className={bannerWarn ? "banner warn" : "banner"}>{banner}</div>}
      {mode === "idle" && (
      <>
      {ocrResult && (
        <details className="panel app-details">
          <summary>票面辨識資料</summary>
          <div className="ticket-ocr-result" data-ticket-ocr="on">
            <ul>
              {[
                ["上車站", ocrResult.departureStation ?? (ocrResult.departureStationText ? `${ocrResult.departureStationText}（未匹配）` : null)],
                ["到站", ocrResult.arrivalStation ?? (ocrResult.arrivalStationText ? `${ocrResult.arrivalStationText}（未匹配）` : null)],
                ["列車", ocrResult.trainName],
                ["出發時間", ocrResult.departureTime],
                ["到達時間", ocrResult.arrivalTime],
                ["日期", ocrResult.travelDate],
                ["經由／路線", ocrResult.routeHint],
                ["票面區間", ocrResult.fareZoneText],
                ["目的站", ocrResult.ticketKind === "fare-zone" ? ocrResult.fareZoneText?.includes("未讀清") ? "未讀到目的站（金額票一般不印），請自行輸入" : "票面沒有印目的站，請自行輸入" : null],
              ].filter((entry): entry is [string, string] => Boolean(entry[1])).map(([label, value]) => (
                <li key={label}><strong>{label}：</strong>{value}</li>
              ))}
            </ul>
            <details>
              <summary>查看 OCR 原文</summary>
              <pre>{ocrResult.rawText || "（沒有辨認到文字）"}</pre>
            </details>
          </div>
        </details>
      )}
      <details className="panel app-details">
        <summary>行程詳情與通知設定</summary>
        <section className="panel">
          <div className="status">
            <span>狀態</span>
            <strong>{statusLabel(matcher.status, mode)}</strong>
            <span>方向</span>
            <strong data-direction={matcher.direction}>{matcher.direction === "forward" ? "順行" : matcher.direction === "reverse" ? "逆行" : "未確定"}</strong>
            <span>現在</span>
            <strong>{matcher.armed ? hereName : "—"}</strong>
            <span>下一站</span>
            <strong>{matcher.armed ? nextName : "—"}</strong>
            <span>剩餘</span>
            <strong>{remaining === null || !matcher.armed ? "—" : `${remaining} 站`}</strong>
            <span>提醒站</span>
            <strong>{line && triggerIndex !== null ? line.stations[triggerIndex].name : "—"}</strong>
            {gpsMeta && <><span>定位</span><strong>{gpsMeta}</strong></>}
          </div>
          {line && destinationIndex !== null && (
            <ol className="stations">
              {line.stations.map((station, index) => (
                <li key={`${station.name}-${index}`} className={matcher.here === index ? "now" : undefined}>
                  <span>{station.name}</span>
                  <span>{index === triggerIndex ? "前 2 站" : index === destinationIndex ? (legKind === "transfer" ? "轉車" : "目的地") : ""}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="panel">
          <p className="photo-label">通知</p>
          <p className="note tight">定位只在畫面開啟時運作；離開或鎖屏會暫停。</p>
          {notifyPerm === "default" && <div className="actions"><button className="secondary" type="button" onClick={() => void askNotify()}>開啟系統通知</button></div>}
          {notifyPerm === "granted" && <p className="note">系統通知已開啟。</p>}
          {notifyPerm === "denied" && <p className="note">系統通知未開啟；畫面提示與聲音仍可使用。</p>}
          {notifyPerm === "unsupported" && <p className="note">瀏覽器不支援系統通知；畫面提示與聲音仍可使用。</p>}
        </section>
        <p className="note">{ATTRIBUTION}</p>
      </details>
      </>
      )}
      {mapOpen && <StationMapPicker fixedOrigin={mapPurpose === "destination" ? mapOrigin?.name ?? ocrResult?.departureStation ?? null : null} purpose={mapPurpose} selection={{ origin: mapOrigin, destination: mapDestination }} destination={query} onSelect={applyMapSelection} onClose={() => setMapOpen(false)} />}
      {screenSaverOpen && mode === "gps" && (
        <button
          className="screen-saver"
          type="button"
          data-screen-saver="on"
          aria-label="螢幕保護中，輕觸返回行程畫面"
          onClick={() => setScreenSaverOpen(false)}
        >
          <span className="screen-saver-train" aria-hidden="true">🚆</span>
          <strong>螢幕保護中</strong>
          <span>這個分頁仍在前景定位。輕觸返回行程。</span>
          <small>切到其他 App 或鎖屏仍會暫停定位。</small>
        </button>
      )}
    </main>
  );
}
