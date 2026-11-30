export type HeldState = {
  here: number | null;
  cleared: number | null;
  frontier: number | null;
};

export type CountdownStop = {
  name: string;
  index: number;
  /** Seconds until the timetable reaches this station. Negative means that gap has already run out. */
  secondsLeft: number;
};

/** The station to keep while the page is hidden. The clock does not move it. */
export function heldStationIndex(state: HeldState): number | null {
  if (state.here !== null) return state.here;
  if (state.cleared !== null) return state.cleared;
  return state.frontier;
}

/**
 * Count down the published gaps after the held station.
 * This does not mark any station passed and does not start a new alert.
 */
export function timetableCountdown(input: {
  stations: { name: string }[];
  gapSeconds: number[];
  heldIndex: number;
  destinationIndex: number;
  elapsedMs: number;
}): { heldIndex: number; heldName: string; stops: CountdownStop[] } {
  const elapsedSec = Math.max(0, Math.floor(input.elapsedMs / 1000));
  const stops: CountdownStop[] = [];
  let cumulative = 0;
  const last = Math.min(input.destinationIndex, input.stations.length - 1);
  for (let index = input.heldIndex; index < last; index += 1) {
    const gap = input.gapSeconds[index];
    if (gap === undefined) break;
    cumulative += gap;
    const next = index + 1;
    stops.push({
      name: input.stations[next].name,
      index: next,
      secondsLeft: cumulative - elapsedSec,
    });
  }
  return {
    heldIndex: input.heldIndex,
    heldName: input.stations[input.heldIndex]?.name ?? "",
    stops,
  };
}

/** Seconds from one station to the next on lines that were not measured. */
export const STATION_GAP_SECONDS = 180;

/**
 * Seconds from the station the rider is at to the destination, using the
 * stored gap after each station. This does not ask a live train service.
 * Returns null when a gap on that stretch is missing.
 */
export function remainingGapSeconds(gapSeconds: number[], fromIndex: number, destinationIndex: number): number | null {
  if (fromIndex < 0 || destinationIndex < 0) return null;
  if (fromIndex === destinationIndex) return 0;
  const forward = fromIndex < destinationIndex;
  const start = forward ? fromIndex : destinationIndex;
  const end = forward ? destinationIndex : fromIndex;
  let total = 0;
  for (let index = start; index < end; index += 1) {
    const gap = gapSeconds[index];
    if (gap === undefined) return null;
    total += gap;
  }
  return total;
}

/**
 * Seconds still left after the fix or tap that confirmed this station.
 * Time only reduces the number. It does not choose a new station.
 * Returns null when a gap on that stretch is missing.
 */
export function tickingRemainingSeconds(input: {
  gapSeconds: number[];
  fromIndex: number;
  destinationIndex: number;
  confirmedAtMs: number;
  nowMs: number;
}): number | null {
  const base = remainingGapSeconds(input.gapSeconds, input.fromIndex, input.destinationIndex);
  if (base === null) return null;
  const elapsed = Math.max(0, Math.floor((input.nowMs - input.confirmedAtMs) / 1000));
  return base - elapsed;
}

/** Whole minutes still left. A leftover part of a minute counts as one. */
export function formatRemainingMinutes(seconds: number): string {
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  return `${minutes} 分`;
}

export function formatCountdown(secondsLeft: number): string {
  const left = Math.max(0, Math.floor(secondsLeft));
  const minutes = Math.floor(left / 60);
  const seconds = left % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Only a hidden GPS trip starts the watch again. Playback stays on the countdown. */
export function shouldResumeWatch(kind: "gps" | "playback" | null): boolean {
  return kind === "gps";
}
