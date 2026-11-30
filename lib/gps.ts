export type GpsButtonState = "blocked" | "ready" | "watching";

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
