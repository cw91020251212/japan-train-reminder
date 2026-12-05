import { describe, expect, it } from "vitest";
import { buildLine, distanceM } from "./geo";
import { initialState, startAtOrigin, step } from "./matcher";
import { omeLine, omeStations } from "./ome-line";
import { ATTRIBUTION, COVERAGE, lineFor, playbackFixes, searchStations, startMode } from "./catalog";

const eastLine = buildLine([
  { name: "A", lat: 35, lng: 139 },
  { name: "B", lat: 35, lng: 139.012 },
  { name: "C", lat: 35, lng: 139.024 },
  { name: "D", lat: 35, lng: 139.036 },
  { name: "E", lat: 35, lng: 139.048 },
  { name: "F", lat: 35, lng: 139.06 },
]);

function atStation(index: number, atMs: number) {
  const station = eastLine.stations[index];
  return { lat: station.lat, lng: station.lng, accuracyM: 15, atMs };
}

describe("buffer alert", () => {
  it("alerts once when the fix first enters the station two stops before the destination", () => {
    let state = initialState();
    const seen: string[] = [];
    for (let i = 0; i < eastLine.stations.length; i++) {
      const result = step(state, { fix: atStation(i, i * 1000), nowMs: i * 1000 }, eastLine, 5, 2);
      state = result.state;
      if (result.event.formal) seen.push(eastLine.stations[i].name);
    }
    expect(seen).toEqual(["D"]);
    expect(state.formalLatched).toBe(true);
    expect(state.here).toBe(5);
  });

  it("does not alert at the station three stops out", () => {
    let state = initialState();
    const atC = step(state, { fix: atStation(2, 0), nowMs: 0 }, eastLine, 5, 2);
    expect(atC.event.formal).toBe(false);
    expect(atC.state.here).toBe(2);
  });

  it("ignores a teleport it cannot explain instead of asking for manual confirmation", () => {
    let state = initialState();
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, eastLine, 5, 2).state;
    const jump = step(state, { fix: atStation(5, 1000), nowMs: 1000 }, eastLine, 5, 2);
    expect(jump.event.formal).toBe(false);
    expect(jump.event.arrived).toBe(false);
    expect(jump.event.ask).toBe(false);
    expect(jump.state.status).toBe("live");
    expect(jump.state.here).toBe(0);
    expect(jump.state.cleared).toBeNull();
  });
});

describe("direction + GPS", () => {
  it("fills skipped stations only after two forward fixes prove the direction", () => {
    let state = initialState();
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, eastLine, 5, 2).state;
    state = step(state, { fix: atStation(1, 1000), nowMs: 1000 }, eastLine, 5, 2).state;
    const justAfter = { ...atStation(1, 2000), lng: eastLine.stations[1].lng + 0.0002 };
    state = step(state, { fix: justAfter, nowMs: 2000 }, eastLine, 5, 2).state;
    expect(state.cleared).toBe(0);

    const jumped = step(state, { fix: atStation(3, 3000), nowMs: 3000 }, eastLine, 5, 2);
    expect(jumped.event.ask).toBe(false);
    expect(jumped.event.inferred).toBe(2);
    expect(jumped.state.cleared).toBe(2);
    expect(jumped.state.here).toBe(3);
    expect(jumped.state.status).toBe("live");
  });

  it("warns once when consecutive fixes move against the selected line", () => {
    let state = initialState();
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, eastLine, 5, 2).state;
    state = step(state, { fix: atStation(1, 1000), nowMs: 1000 }, eastLine, 5, 2).state;
    state = step(state, { fix: atStation(2, 2000), nowMs: 2000 }, eastLine, 5, 2).state;
    expect(state.direction).toBe("forward");

    const firstBack = step(state, { fix: atStation(1, 3000), nowMs: 3000 }, eastLine, 5, 2);
    expect(firstBack.event.reversed).toBe(false);
    const secondBack = step(firstBack.state, { fix: atStation(0, 4000), nowMs: 4000 }, eastLine, 5, 2);
    expect(secondBack.event.reversed).toBe(true);
    expect(secondBack.state.status).toBe("reversed");
    expect(secondBack.state.here).toBe(0);

    const stillBack = step(secondBack.state, { fix: atStation(1, 5000), nowMs: 5000 }, eastLine, 5, 2);
    expect(stillBack.event.reversed).toBe(false);
    expect(stillBack.state.status).toBe("reversed");

    const forwardAgain = step(stillBack.state, { fix: atStation(2, 6000), nowMs: 6000 }, eastLine, 5, 2);
    expect(forwardAgain.event.recovered).toBe(true);
    expect(forwardAgain.state.status).toBe("live");
  });
});

describe("failures", () => {
  it("accepts the only station inside a poor fix's uncertainty circle", () => {
    const station = eastLine.stations[1];
    const result = step(
      initialState(),
      {
        fix: { lat: station.lat, lng: station.lng + 0.001645, accuracyM: 250, atMs: 0 },
        nowMs: 0,
      },
      eastLine,
      5,
      2,
    );
    expect(result.state.here).toBe(1);
    expect(result.state.cleared).toBe(0);
    expect(result.state.status).toBe("live");
  });

  it("does not guess when two stations are inside the uncertainty circle", () => {
    const short = buildLine([
      { name: "A", lat: 35, lng: 139 },
      { name: "B", lat: 35, lng: 139.003 },
    ]);
    const result = step(
      initialState(),
      { fix: { lat: 35, lng: 139.0015, accuracyM: 250, atMs: 0 }, nowMs: 0 },
      short,
      1,
      2,
    );
    expect(result.state.here).toBeNull();
    expect(result.state.status).toBe("seeking");
  });

  it("does not use a station when the fix is too poor or too far off the line", () => {
    const station = eastLine.stations[1];
    const tooPoor = step(
      initialState(),
      {
        fix: { lat: station.lat, lng: station.lng + 0.001645, accuracyM: 350, atMs: 0 },
        nowMs: 0,
      },
      eastLine,
      5,
      2,
    );
    expect(tooPoor.state.here).toBeNull();
    const offLine = step(
      initialState(),
      {
        fix: { lat: station.lat + 0.002742, lng: station.lng, accuracyM: 250, atMs: 0 },
        nowMs: 0,
      },
      eastLine,
      5,
      2,
    );
    expect(offLine.state.here).toBeNull();
  });

  it("ignores a fix far off the corridor", () => {
    let state = initialState();
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, eastLine, 5, 2).state;
    const off = step(
      state,
      { fix: { lat: 35.01, lng: eastLine.stations[1].lng, accuracyM: 15, atMs: 1000 }, nowMs: 1000 },
      eastLine,
      5,
      2,
    );
    expect(off.state.here).toBe(0);
    expect(off.event.formal).toBe(false);
  });

  it("marks wrong line after repeated precise off-corridor fixes and does not alert", () => {
    let state = initialState();
    let formal = false;
    for (let i = 0; i < 6; i++) {
      const result = step(
        state,
        {
          fix: { lat: 35.008, lng: 139.01 + i * 0.002, accuracyM: 20, atMs: i * 1000 },
          nowMs: i * 1000,
        },
        eastLine,
        5,
        2,
      );
      state = result.state;
      formal = formal || result.event.formal;
    }
    expect(formal).toBe(false);
    expect(state.status).toBe("wrong-line");
  });

  it("moves one station by the stored gap without needing a new GPS fix", () => {
    const line = buildLine(eastLine.stations, [30, 30, 30, 30, 30]);
    let state = initialState();
    const fixes = playbackFixes(line, 200, 1000, 0);
    let now = 0;
    for (const fix of fixes) {
      now = fix.atMs;
      const result = step(state, { fix, nowMs: now }, line, 5, 2);
      state = result.state;
      if (state.cleared === 2) break;
    }
    expect(state.cleared).toBe(2);
    const moved = step(state, { nowMs: now + 31_000 }, line, 5, 2);
    expect(moved.state.status).toBe("live");
    expect(moved.event.early).toBe(false);
    expect(moved.state.here).toBe(3);
    expect(moved.state.estimated).toBe(true);
    expect(moved.event.formal).toBe(true);
    expect(moved.event.ask).toBe(false);
  });

  it("advances to the destination from the stored gaps", () => {
    let state = initialState();
    state = step(state, { fix: atStation(3, 0), nowMs: 0 }, eastLine, 5, 2).state;
    expect(state.here).toBe(3);
    const later = step(state, { nowMs: 400_000 }, eastLine, 5, 2);
    expect(later.state.here).toBe(5);
    expect(later.state.arrived).toBe(true);
    expect(later.event.arrived).toBe(true);
  });

  it("does not mark stations passed from a stale fix or a missing fix", () => {
    let state = initialState();
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, eastLine, 5, 2).state;
    const stale = step(
      state,
      { fix: { ...atStation(3, 1_000), atMs: 1_000 - 60_000 }, nowMs: 1_000 },
      eastLine,
      5,
      2,
    );
    expect(stale.state.here).toBe(0);
    expect(stale.state.cleared).toBeNull();
    expect(stale.event.formal).toBe(false);
    expect(stale.event.ask).toBe(false);
    const missing = step(stale.state, { nowMs: 2_000 }, eastLine, 5, 2);
    expect(missing.state.here).toBe(0);
    expect(missing.state.cleared).toBeNull();
    expect(missing.event.ask).toBe(false);
  });

  it("infers a two-station jump from the line order without asking", () => {
    const line = buildLine(eastLine.stations, [30, 30, 30, 30, 30]);
    let state = startAtOrigin(initialState(), line, 0);
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, line, 5, 2).state;
    const jumped = step(state, { fix: atStation(2, 5_000), nowMs: 5_000 }, line, 5, 2);
    expect(jumped.event.ask).toBe(false);
    expect(jumped.state.status).toBe("live");
    expect(jumped.state.here).toBe(2);
    expect(jumped.state.cleared).toBe(1);
    expect(jumped.event.inferred).toBe(2);
    expect(jumped.event.formal).toBe(false);

    const timed = step(jumped.state, { nowMs: 61_000 }, line, 5, 2);
    expect(timed.event.ask).toBe(false);
    expect(timed.state.here).toBe(3);
    expect(timed.state.cleared).toBe(2);
    expect(timed.event.formal).toBe(true);

  });
});

describe("underground estimate", () => {
  it("starts at the confirmed boarding station and reaches the reminder with no GPS fix", () => {
    const line = buildLine(eastLine.stations, [30, 30, 30, 30, 30]);
    let state = startAtOrigin(initialState(), line, 0);
    expect(state.here).toBe(0);
    expect(state.armed).toBe(true);
    expect(state.estimated).toBe(true);

    const first = step(state, { nowMs: 31_000 }, line, 5, 2);
    state = first.state;
    expect(state.here).toBe(1);
    expect(first.event.formal).toBe(false);

    const trigger = step(state, { nowMs: 91_000 }, line, 5, 2);
    state = trigger.state;
    expect(state.here).toBe(3);
    expect(state.cleared).toBe(2);
    expect(trigger.event.formal).toBe(true);
    expect(trigger.event.ask).toBe(false);

    const arrived = step(state, { nowMs: 151_000 }, line, 5, 2);
    expect(arrived.state.here).toBe(5);
    expect(arrived.event.arrived).toBe(true);
  });

  it("lets a recent GPS fix override the clock estimate", () => {
    const line = buildLine(eastLine.stations, [30, 30, 30, 30, 30]);
    let state = startAtOrigin(initialState(), line, 0);
    state = step(state, { fix: atStation(0, 0), nowMs: 0 }, line, 5, 2).state;
    const stillThere = step(state, { nowMs: 10_000 }, line, 5, 2);
    expect(stillThere.state.here).toBe(0);
    expect(stillThere.event.formal).toBe(false);
  });

  it("stops estimating at an intermediate destination, not at the end of the line", () => {
    const line = buildLine(eastLine.stations, [30, 30, 30, 30, 30]);
    let state = startAtOrigin(initialState(), line, 0);
    const result = step(state, { nowMs: 400_000 }, line, 3, 2);
    state = result.state;
    expect(state.here).toBe(3);
    expect(state.arrived).toBe(true);
    expect(result.event.arrived).toBe(true);
  });
});

describe("Ome slice", () => {
  it("keeps station buffers from overlapping", () => {
    for (let i = 1; i < omeLine.chainageM.length; i++) {
      const gap = omeLine.chainageM[i] - omeLine.chainageM[i - 1];
      expect(gap).toBeGreaterThan(1000);
      expect(omeLine.radiusM[i - 1] + omeLine.radiusM[i]).toBeLessThan(gap);
    }
  });

  it("playback from Fussa toward Ome alerts on entering Kabe and not before", () => {
    const fixes = playbackFixes(omeLine, 200, 2000, 1_700_000_000_000);
    let state = initialState();
    const alerts: number[] = [];
    for (const fix of fixes) {
      const before = state.formalLatched;
      const result = step(state, { fix, nowMs: fix.atMs }, omeLine, 5, 2);
      state = result.state;
      if (result.event.formal && !before) {
        alerts.push(fix.atMs);
        const kabe = omeStations[3];
        expect(distanceM(fix, kabe)).toBeLessThanOrEqual(250);
        expect(state.here).toBe(3);
      }
    }
    expect(alerts).toHaveLength(1);
    expect(state.arrived).toBe(true);
    expect(state.here).toBe(5);
  });
});

describe("station pick", () => {
  it("returns name, company, and line, and keeps same names apart", () => {
    expect(searchStations("")).toEqual([]);
    const rows = searchStations("新宿").filter((row) => row.name === "新宿");
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(new Set(rows.map((row) => row.company + row.line)).size).toBe(rows.length);
    expect(rows.find((row) => row.line === "山手線")?.rideable).toBe(false);
    expect(rows.find((row) => row.line.includes("丸ノ内"))?.rideable).toBe(false);
    expect(rows.find((row) => row.line === "中央線")?.rideable).toBe(false);
    const kabe = searchStations("河辺").filter((row) => row.name === "河辺");
    expect(kabe).toEqual([
      expect.objectContaining({
        name: "河辺",
        company: "東日本旅客鉄道",
        line: "青梅線",
        rideable: true,
        lineIndex: 3,
      }),
    ]);
  });

  it("keeps the N02 Fussa–Ome path auto and alerts at 河辺", () => {
    const dest = searchStations("青梅").find((row) => row.name === "青梅" && row.line === "青梅線");
    expect(dest?.rideable).toBe(true);
    expect(dest?.lineIndex).toBe(5);
    const line = lineFor(dest!.pathId!);
    expect(line).not.toBeNull();
    expect(line!.stations.map((station) => station.name)).toEqual(["福生", "羽村", "小作", "河辺", "東青梅", "青梅"]);
    for (let i = 1; i < line!.chainageM.length; i++) expect(line!.chainageM[i]).toBeGreaterThan(line!.chainageM[i - 1]);
    const west = searchStations("宮ノ平").find((row) => row.line === "青梅線");
    expect(west).toMatchObject({ rideable: false, reason: "tunnel" });
    expect(searchStations("奥多摩").find((row) => row.line === "青梅線")?.reason).toBe("tunnel");
    expect(ATTRIBUTION).toContain("CC BY 4.0");
    expect(ATTRIBUTION).toContain("国土交通省");
    expect(COVERAGE.counts.A).toBeGreaterThan(0);
    expect(COVERAGE.counts.reasons.subway).toBeGreaterThan(0);
    expect(COVERAGE.counts.reasons.tunnel).toBe(1);

    const fixes = playbackFixes(line!, 200, 2000, 1_700_000_000_000);
    let state = initialState();
    const alerts: number[] = [];
    for (const fix of fixes) {
      const before = state.formalLatched;
      const result = step(state, { fix, nowMs: fix.atMs }, line!, 5, 2);
      state = result.state;
      if (result.event.formal && !before) {
        alerts.push(fix.atMs);
        expect(distanceM(fix, line!.stations[3])).toBeLessThanOrEqual(250);
        expect(state.here).toBe(3);
      }
    }
    expect(alerts).toHaveLength(1);
    expect(state.arrived).toBe(true);
    expect(state.here).toBe(5);
  });

  it("lets a dense Yamanote trip alert two stops out only as a warned start", () => {
    const dest = searchStations("目黒").find((row) => row.name === "目黒" && row.line === "山手線");
    expect(dest?.rideable).toBe(false);
    expect(dest?.reason).toBe("dense");
    expect(startMode(dest!)).toBe("warn");
    const parallel = searchStations("東中野").find((row) => row.name === "東中野" && row.line === "中央線");
    expect(parallel?.reason).toBe("parallel");
    expect(startMode(parallel!)).toBe("warn");
    const line = lineFor(dest!.pathId!);
    expect(line!.stations.map((station) => station.name)).toEqual(
      expect.arrayContaining(["品川", "大崎", "五反田", "目黒"]),
    );
    const fixes = playbackFixes(line!, 50, 2000, 1_700_000_000_000);
    let state = initialState();
    let alerts = 0;
    for (const fix of fixes) {
      const result = step(state, { fix, nowMs: fix.atMs }, line!, dest!.lineIndex!, 2);
      state = result.state;
      if (result.event.formal) {
        alerts += 1;
        expect(state.here).toBe(dest!.lineIndex! - 2);
      }
    }
    expect(alerts).toBe(1);
    expect(state.arrived).toBe(true);
  });

  it("starts subway and tunnel rows automatically but keeps unrideable short rows blocked", () => {
    const metro = searchStations("新宿").find((row) => row.line.includes("丸ノ内") && row.name === "新宿");
    expect(metro).toMatchObject({ reason: "subway", rideable: false, pathId: expect.any(String) });
    expect(metro?.lineIndex).toEqual(expect.any(Number));
    expect(startMode(metro!)).toBe("auto");
    const west = searchStations("奥多摩").find((row) => row.line === "青梅線");
    expect(startMode(west!)).toBe("blocked");
    const keio = searchStations("新宿").find((row) => row.line === "京王線" && row.name === "新宿");
    expect(keio?.grade).toBe("A");
    expect(startMode(keio!)).toBe("blocked");
  });
});
