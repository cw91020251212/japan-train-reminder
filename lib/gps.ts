export type GpsButtonState = "blocked" | "ready" | "watching";

export const FIRST_FIX_TIMEOUT_MS = 20_000;

export function firstFixTimedOut(startedAt: number, now: number, receivedFix: boolean): boolean {
  return !receivedFix && now - startedAt >= FIRST_FIX_TIMEOUT_MS;
}

export function gpsButtonState(input: {
  canRun: boolean;
  mode: "idle" | "playback" | "gps" | "cover" | "manual";
}): GpsButtonState {
  if (input.mode === "gps") return "watching";
  if (input.mode !== "idle" || !input.canRun) return "blocked";
  return "ready";
}

/** Hidden pages do not feed the matcher. The caller clears the watch. */
export function shouldFeedMatcher(visibility: "visible" | "hidden" | "prerender"): boolean {
  return visibility !== "hidden";
}
