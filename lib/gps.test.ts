import { describe, expect, it } from "vitest";
import { lineFor, searchStations } from "./catalog";
import { firstFixTimedOut, FIRST_FIX_TIMEOUT_MS, gpsButtonState, shouldFeedMatcher } from "./gps";
import { initialState, step } from "./matcher";

describe("gps button", () => {
  it("stays blocked until a trip can start, then shows a watch while locating", () => {
    expect(gpsButtonState({ canRun: false, mode: "idle" })).toBe("blocked");
    expect(gpsButtonState({ canRun: true, mode: "idle" })).toBe("ready");
    expect(gpsButtonState({ canRun: true, mode: "playback" })).toBe("blocked");
    expect(gpsButtonState({ canRun: true, mode: "gps" })).toBe("watching");
    expect(gpsButtonState({ canRun: false, mode: "gps" })).toBe("watching");
  });
});

describe("first GPS fix deadline", () => {
  it("times out only after the wait when no fix was received", () => {
    expect(firstFixTimedOut(1000, 1000 + FIRST_FIX_TIMEOUT_MS - 1, false)).toBe(false);
    expect(firstFixTimedOut(1000, 1000 + FIRST_FIX_TIMEOUT_MS, false)).toBe(true);
    expect(firstFixTimedOut(1000, 1000 + FIRST_FIX_TIMEOUT_MS * 2, true)).toBe(false);
  });
});

describe("gps readings", () => {
  it("uses the same matcher as playback when the watch reports the Ome station positions", () => {
    const ome = searchStations("青梅").find(
      (station) => station.line === "青梅線" && station.company.includes("東日本") && station.name === "青梅",
    );
    const line = ome?.pathId ? lineFor(ome.pathId) : null;
    expect(line).not.toBeNull();
    if (!line || ome?.lineIndex == null) return;
    let state = initialState();
    let formal = "";
    for (const name of ["福生", "羽村", "小作", "河辺", "東青梅", "青梅"]) {
      const index = line.stations.findIndex((station) => station.name === name);
      const station = line.stations[index];
      const result = step(
        state,
        { fix: { lat: station.lat, lng: station.lng, accuracyM: 15, atMs: index * 2000 }, nowMs: index * 2000 },
        line,
        ome.lineIndex,
        2,
      );
      state = result.state;
      if (result.event.formal) formal = name;
    }
    expect(formal).toBe("河辺");
    expect(state.arrived).toBe(true);
    expect(state.here).toBe(ome.lineIndex);
  });
});

describe("visible watch", () => {
  it("feeds the matcher only while the page is visible", () => {
    expect(shouldFeedMatcher("visible")).toBe(true);
    expect(shouldFeedMatcher("prerender")).toBe(true);
    expect(shouldFeedMatcher("hidden")).toBe(false);
  });
});
