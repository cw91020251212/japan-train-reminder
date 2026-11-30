import { describe, expect, it } from "vitest";
import { lineFor, searchStations } from "./catalog";
import { ESTIMATE_NOTE, publishedGapSeconds, publishedTimetable, TIMETABLE_NOTE } from "./timetable";

describe("published timetables", () => {
  it("uses the Akechi stop times and does not invent a train position", () => {
    const row = publishedTimetable("p2422");
    expect(row).toMatchObject({ company: "明知鉄道", line: "明知線", license: "CC BY 4.0" });
    expect(row?.gaps).toEqual([240, 420, 180, 420, 180, 120, 300, 300, 480, 300]);
    expect(row && "lat" in row).toBe(false);
    expect(lineFor("p2422")?.gapSeconds).toEqual(row?.gaps);
    expect(TIMETABLE_NOTE).toContain("時刻表");
    expect(TIMETABLE_NOTE).toContain("不是列車現在位置");
  });

  it("leaves the Ome line on the station-gap estimate", () => {
    const ome = searchStations("青梅").find((station) => station.name === "青梅" && station.line === "青梅線");
    expect(publishedTimetable(ome!.pathId)).toBeNull();
    expect(publishedGapSeconds(ome!.pathId!, 6)).toBeNull();
    expect(lineFor(ome!.pathId!)?.gapSeconds.every((gap) => gap === 180)).toBe(true);
    expect(ESTIMATE_NOTE).toContain("沒有公開時刻表");
  });
});
