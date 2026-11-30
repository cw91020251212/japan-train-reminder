import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  formatRemainingMinutes,
  heldStationIndex,
  remainingGapSeconds,
  shouldResumeWatch,
  tickingRemainingSeconds,
  timetableCountdown,
} from "./cover";

const stations = ["福生", "羽村", "小作", "河辺", "東青梅", "青梅"].map((name) => ({ name }));
const gaps = [180, 180, 180, 180, 180];

describe("hidden trip", () => {
  it("keeps the station the rider is in", () => {
    expect(heldStationIndex({ here: 3, cleared: 2, frontier: 3 })).toBe(3);
    expect(heldStationIndex({ here: null, cleared: 2, frontier: 3 })).toBe(2);
    expect(heldStationIndex({ here: null, cleared: null, frontier: null })).toBeNull();
  });

  it("counts down the timetable gaps and does not move the held station", () => {
    const fresh = timetableCountdown({
      stations,
      gapSeconds: gaps,
      heldIndex: 3,
      destinationIndex: 5,
      elapsedMs: 0,
    });
    expect(fresh.heldIndex).toBe(3);
    expect(fresh.heldName).toBe("河辺");
    expect(fresh.stops.map((stop) => [stop.name, stop.secondsLeft])).toEqual([
      ["東青梅", 180],
      ["青梅", 360],
    ]);
    expect(formatCountdown(180)).toBe("3:00");

    const later = timetableCountdown({
      stations,
      gapSeconds: gaps,
      heldIndex: 3,
      destinationIndex: 5,
      elapsedMs: 200_000,
    });
    expect(later.heldIndex).toBe(3);
    expect(later.stops[0].secondsLeft).toBe(-20);
    expect(formatCountdown(later.stops[0].secondsLeft)).toBe("0:00");
    expect(formatCountdown(later.stops[1].secondsLeft)).toBe("2:40");
  });

  it("adds the station gaps still left and shows them as minutes", () => {
    expect(remainingGapSeconds(gaps, 3, 5)).toBe(360);
    expect(formatRemainingMinutes(360)).toBe("6 分");
    expect(remainingGapSeconds(gaps, 4, 5)).toBe(180);
    expect(formatRemainingMinutes(180)).toBe("3 分");
    expect(remainingGapSeconds(gaps, 5, 5)).toBe(0);
    expect(formatRemainingMinutes(0)).toBe("0 分");
    expect(remainingGapSeconds(Array.from({ length: 12 }, () => 180), 12, 10)).toBe(360);
    expect(formatRemainingMinutes(90)).toBe("2 分");
    expect(remainingGapSeconds([180], 0, 2)).toBeNull();
  });

  it("counts the stored gap down from the confirming time and leaves the station index alone", () => {
    const confirmed = { gapSeconds: gaps, fromIndex: 3, destinationIndex: 5, confirmedAtMs: 10_000 };
    expect(tickingRemainingSeconds({ ...confirmed, nowMs: 10_000 })).toBe(360);
    const later = tickingRemainingSeconds({ ...confirmed, nowMs: 10_000 + 75_000 });
    expect(later).toBe(285);
    expect(formatCountdown(later!)).toBe("4:45");
    const expired = tickingRemainingSeconds({ ...confirmed, nowMs: 10_000 + 400_000 });
    expect(expired).toBe(-40);
    expect(formatCountdown(expired!)).toBe("0:00");
    expect(confirmed.fromIndex).toBe(3);
  });

  it("resumes the watch only for a GPS trip", () => {
    expect(shouldResumeWatch("gps")).toBe(true);
    expect(shouldResumeWatch("playback")).toBe(false);
    expect(shouldResumeWatch(null)).toBe(false);
  });
});
