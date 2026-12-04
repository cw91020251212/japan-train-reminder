import { distanceM, projectOntoLine, type LineGeom } from "./geo";

export type Fix = {
  lat: number;
  lng: number;
  accuracyM: number;
  atMs: number;
};

export type Status = "seeking" | "live" | "paused" | "wrong-line" | "reversed" | "ask";

export type MatcherState = {
  here: number | null;
  cleared: number | null;
  frontier: number | null;
  status: Status;
  /** Direction of travel along the selected line, from consecutive GPS projections. */
  direction: "forward" | "reverse" | "unknown";
  /** Signed run of same-direction fixes; 2 or more is treated as a direction. */
  directionRun: number;
  lastProjectedM: number | null;
  reverseLatched: boolean;
  armed: boolean;
  formalLatched: boolean;
  earlyLatched: boolean;
  arrived: boolean;
  lastGood: { c: number; atMs: number } | null;
  pendingClearIndex: number | null;
  pendingClearCount: number;
  precise: Array<"on" | "off">;
  askLatched: boolean;
};

export type StepEvent = {
  formal: boolean;
  early: boolean;
  arrived: boolean;
  ask: boolean;
  /** Stations filled in from a confirmed forward direction and a GPS jump. */
  inferred: number;
  reversed: boolean;
  recovered: boolean;
};

export type AskAnswer = "not-yet" | "passed-next" | "wrong-train";

/**
 * A poor fix is still usable when the selected line has exactly one station
 * inside the uncertainty circle. Two or more candidates means we must not guess.
 */
function uniqueStationNear(fix: Fix, line: LineGeom): number | null {
  if (fix.accuracyM > 300) return null;
  const limit = Math.min(300, Math.max(150, fix.accuracyM));
  let found: number | null = null;
  for (let i = 0; i < line.stations.length; i++) {
    if (distanceM(fix, line.stations[i]) <= limit) {
      if (found !== null) return null;
      found = i;
    }
  }
  return found;
}

export function initialState(): MatcherState {
  return {
    here: null,
    cleared: null,
    frontier: null,
    status: "seeking",
    direction: "unknown",
    directionRun: 0,
    lastProjectedM: null,
    reverseLatched: false,
    armed: false,
    formalLatched: false,
    earlyLatched: false,
    arrived: false,
    lastGood: null,
    pendingClearIndex: null,
    pendingClearCount: 0,
    precise: [],
    askLatched: false,
  };
}

function blankEvent(): StepEvent {
  return { formal: false, early: false, arrived: false, ask: false, inferred: 0, reversed: false, recovered: false };
}

/** The next station a person can mark passed. One station, never a jump. */
export function nextPassedIndex(state: MatcherState, stationCount: number): number | null {
  const next = (state.cleared ?? -1) + 1;
  if (next < 0 || next >= stationCount) return null;
  return next;
}

function twoStationLimitMs(line: LineGeom, state: MatcherState): number | null {
  const base = state.here ?? state.cleared;
  if (base === null || base + 2 >= line.stations.length) return null;
  const first = line.gapSeconds[base];
  const second = line.gapSeconds[base + 1];
  if (first === undefined || second === undefined) return null;
  return (first + second) * 1000;
}

function raiseAsk(state: MatcherState, event: StepEvent, line: LineGeom): { state: MatcherState; event: StepEvent } {
  if (nextPassedIndex(state, line.stations.length) === null) return { state, event };
  if (!state.askLatched) {
    state.askLatched = true;
    event.ask = true;
  }
  state.status = "ask";
  return { state, event };
}

function applyClock(
  state: MatcherState,
  nowMs: number,
  line: LineGeom,
  trigger: number,
  event: StepEvent,
): { state: MatcherState; event: StepEvent } {
  if (!state.lastGood || state.status === "wrong-line" || state.status === "reversed" || state.status === "ask") {
    return { state, event };
  }
  const elapsed = nowMs - state.lastGood.atMs;
  const limit = twoStationLimitMs(line, state);
  if (limit !== null && elapsed > limit) return raiseAsk(state, event, line);
  if (elapsed > 20_000) state.status = "paused";
  const gap = state.cleared === null ? undefined : line.gapSeconds[state.cleared];
  if (
    state.status === "paused" &&
    state.cleared !== null &&
    state.cleared === trigger - 1 &&
    gap !== undefined &&
    elapsed > gap * 1000 &&
    !state.earlyLatched &&
    !state.formalLatched
  ) {
    state.earlyLatched = true;
    event.early = true;
  }
  return { state, event };
}

export function step(
  prev: MatcherState,
  input: { fix?: Fix; nowMs: number },
  line: LineGeom,
  destinationIndex: number,
  leadStops: number,
): { state: MatcherState; event: StepEvent } {
  const event = blankEvent();
  const state: MatcherState = { ...prev, precise: prev.precise.slice() };
  const trigger = destinationIndex - leadStops;

  if (!input.fix) return applyClock(state, input.nowMs, line, trigger, event);

  const age = input.nowMs - input.fix.atMs;
  const proj = projectOntoLine(input.fix, line);
  if (input.fix.accuracyM <= 80) {
    if (proj.crossM > 150) state.precise.push("off");
    else if (proj.crossM <= 80) state.precise.push("on");
    state.precise = state.precise.slice(-6);
    const offs = state.precise.filter((item) => item === "off").length;
    if (state.precise.length >= 6 && offs >= 4) state.status = "wrong-line";
  }
  if (state.status === "wrong-line") return { state, event };

  const accurate = input.fix.accuracyM <= 120 && proj.crossM <= 80;
  const unique = accurate ? null : uniqueStationNear(input.fix, line);
  const good = age <= 15_000 && (accurate || (unique !== null && proj.crossM <= 200));
  if (!good) return applyClock(state, input.nowMs, line, trigger, event);

  let here: number | null = null;
  const weak = unique !== null;
  if (weak) {
    here = unique;
  } else {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < line.stations.length; i++) {
      const delta = Math.abs(proj.alongM - line.chainageM[i]);
      if (delta <= line.radiusM[i] + 0.5 && delta < best) {
        best = delta;
        here = i;
      }
    }
  }

  // Direction comes from consecutive projections along the known line, not
  // from the phone compass. A compass is unreliable underground and in tunnels;
  // the line order is the reliable part.
  if (state.lastProjectedM !== null) {
    const delta = proj.alongM - state.lastProjectedM;
    const threshold = Math.max(25, Math.min(150, input.fix.accuracyM));
    if (delta > threshold) {
      state.directionRun = state.directionRun > 0 ? state.directionRun + 1 : 1;
      if (state.directionRun >= 2) state.direction = "forward";
    } else if (delta < -threshold) {
      state.directionRun = state.directionRun < 0 ? state.directionRun - 1 : -1;
      if (state.directionRun <= -2) state.direction = "reverse";
    }
  }
  state.lastProjectedM = proj.alongM;

  if (state.direction === "reverse") {
    if (here !== null) {
      state.here = here;
      state.frontier = state.frontier === null ? here : Math.max(state.frontier, here);
    }
    state.lastGood = {
      c: weak && here !== null ? line.chainageM[here] : proj.alongM,
      atMs: input.fix.atMs,
    };
    state.armed = true;
    state.status = "reversed";
    state.askLatched = false;
    if (!state.reverseLatched) {
      state.reverseLatched = true;
      event.reversed = true;
    }
    return { state, event };
  }

  if (state.status === "reversed" && state.direction === "forward") {
    state.status = "live";
    state.reverseLatched = false;
    event.recovered = true;
  }

  if (state.frontier !== null) {
    const capIndex = Math.min(state.frontier + 1, line.stations.length - 1);
    const cap = line.chainageM[capIndex] + line.radiusM[capIndex];
    if (proj.alongM > cap + 1) {
      const canInfer =
        state.direction === "forward" &&
        state.directionRun >= 2 &&
        state.cleared !== null &&
        here !== null &&
        here > state.cleared + 1 &&
        here - state.cleared - 1 <= 4;
      if (canInfer && state.cleared !== null && here !== null) {
        event.inferred = here - state.cleared - 1;
        state.cleared = here - 1;
        state.pendingClearIndex = null;
        state.pendingClearCount = 0;
      } else {
        if (twoStationLimitMs(line, state) === null) return { state, event };
        return raiseAsk(state, event, line);
      }
    }
  }

  state.here = here;
  if (here !== null) state.frontier = state.frontier === null ? here : Math.max(state.frontier, here);

  const clearTarget = (state.cleared ?? -1) + 1;
  if (weak && here !== null) {
    if (state.cleared !== null && here > state.cleared + 1) {
      event.inferred = Math.max(event.inferred, here - state.cleared - 1);
    }
    if (here > 0) state.cleared = Math.max(state.cleared ?? -1, here - 1);
    state.pendingClearIndex = null;
    state.pendingClearCount = 0;
  } else if (clearTarget < line.stations.length) {
    const exit = line.chainageM[clearTarget] + line.radiusM[clearTarget];
    const after = clearTarget + 1;
    const exitAfter =
      after < line.stations.length ? line.chainageM[after] + line.radiusM[after] : Number.POSITIVE_INFINITY;
    const increasing = state.lastGood !== null && proj.alongM > state.lastGood.c + 1;
    if (proj.alongM > exit && proj.alongM <= exitAfter && increasing) {
      if (state.pendingClearIndex === clearTarget) state.pendingClearCount += 1;
      else {
        state.pendingClearIndex = clearTarget;
        state.pendingClearCount = 1;
      }
      if (state.pendingClearCount >= 2) {
        state.cleared = clearTarget;
        state.pendingClearIndex = null;
        state.pendingClearCount = 0;
      }
    } else if (proj.alongM <= exit) {
      state.pendingClearIndex = null;
      state.pendingClearCount = 0;
    }
  }

  state.lastGood = { c: weak && here !== null ? line.chainageM[here] : proj.alongM, atMs: input.fix.atMs };
  state.armed = true;
  state.status = "live";
  state.askLatched = false;

  if (here === trigger && trigger >= 0 && !state.formalLatched) {
    state.formalLatched = true;
    event.formal = true;
  }
  if (here === destinationIndex && !state.arrived) {
    state.arrived = true;
    event.arrived = true;
  }
  return { state, event };
}

export function answerAsk(prev: MatcherState, answer: AskAnswer, nowMs: number, line: LineGeom): MatcherState {
  const state: MatcherState = {
    ...prev,
    precise: prev.precise.slice(),
    lastGood: prev.lastGood ? { ...prev.lastGood } : null,
  };
  if (state.status !== "ask") return state;
  if (answer === "wrong-train") {
    state.status = "wrong-line";
    state.askLatched = false;
    return state;
  }
  if (answer === "passed-next") {
    const next = nextPassedIndex(state, line.stations.length);
    if (next !== null) state.cleared = next;
  }
  if (state.lastGood) state.lastGood.atMs = nowMs;
  state.askLatched = false;
  state.status = "paused";
  return state;
}
