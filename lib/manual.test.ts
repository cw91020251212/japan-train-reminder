import { describe, expect, it } from "vitest";
import { CATALOG, searchStations, startMode } from "./catalog";
import { canManualDestination, isManualReason, manualNext, manualStations, tapManual } from "./manual";

describe("manual subway and tunnel trips", () => {
  it("starts GPS automatically and still orders Ginza from the rail geometry", () => {
    const ginza = searchStations("銀座").find((row) => row.line === "3号線銀座線" && row.name === "銀座");
    expect(ginza?.reason).toBe("subway");
    expect(startMode(ginza!)).toBe("auto");
    const stops = manualStations(CATALOG, ginza!);
    expect(stops.map((stop) => stop.name)).toEqual([
      "浅草",
      "田原町",
      "稲荷町",
      "上野",
      "上野広小路",
      "末広町",
      "神田",
      "三越前",
      "日本橋",
      "京橋",
      "銀座",
      "新橋",
      "虎ノ門",
      "溜池山王",
      "赤坂見附",
      "青山一丁目",
      "外苑前",
      "表参道",
      "渋谷",
    ]);
    expect(ginza?.lineIndex).toBe(10);
  });

  it("alerts two taps before Ginza and does not alert again", () => {
    const ginza = searchStations("銀座").find((row) => row.line === "3号線銀座線" && row.name === "銀座")!;
    const stops = manualStations(CATALOG, ginza);
    const names = stops.map((stop) => stop.name);
    const first = tapManual({
      formalLatched: false,
      arrived: false,
      tapped: 7,
      destination: ginza.lineIndex!,
      count: names.length,
      lead: 2,
      names,
    });
    expect(first.formal).toBe(false);
    const alert = tapManual({ ...first, tapped: 8, destination: 10, count: names.length, lead: 2, names });
    expect(alert.formal).toBe(true);
    expect(alert.text).toBe("進入日本橋。目的地銀座還有 2 站：京橋、銀座。");
    expect(manualNext(alert.here, 10, names)).toBe("京橋");
    const again = tapManual({ ...alert, tapped: 8, destination: 10, count: names.length, lead: 2, names });
    expect(again.formal).toBe(false);
  });

  it("alerts from the other direction and leaves short lines blocked", () => {
    const ginza = searchStations("銀座").find((row) => row.line === "3号線銀座線" && row.name === "銀座")!;
    const names = manualStations(CATALOG, ginza).map((stop) => stop.name);
    const other = tapManual({
      formalLatched: false,
      arrived: false,
      tapped: 12,
      destination: 10,
      count: names.length,
      lead: 2,
      names,
    });
    expect(other.text).toBe("進入虎ノ門。目的地銀座還有 2 站：新橋、銀座。");
    const short = searchStations("新宿").find((row) => row.line === "京王線" && row.name === "新宿");
    expect(isManualReason(short!.reason)).toBe(false);
    expect(startMode(short!)).toBe("blocked");
    expect(canManualDestination(0, 2, 2)).toBe(false);
  });

  it("offers a manual fallback on a normal line when GPS is unavailable", () => {
    const shinjuku = searchStations("新宿").find((row) => row.line === "山手線" && row.name === "新宿")!;
    expect(manualStations(CATALOG, shinjuku)).toEqual([]);
    const fallback = manualStations(CATALOG, shinjuku, true);
    expect(fallback.length).toBeGreaterThan(2);
    expect(fallback.map((stop) => stop.name)).toContain("新宿");
    expect(fallback.every((stop) => stop.line === shinjuku.line && stop.company === shinjuku.company)).toBe(true);
  });

  it("orders the Ome tunnel and alerts two stops before the end", () => {
    const end = searchStations("宮ノ平").find((row) => row.line === "青梅線");
    expect(end?.reason).toBe("tunnel");
    expect(startMode(end!)).toBe("blocked");
    const stops = manualStations(CATALOG, end!);
    expect(stops[0]?.name).toBe("奥多摩");
    expect(stops.at(-1)?.name).toBe("宮ノ平");
    const names = stops.map((stop) => stop.name);
    const alert = tapManual({
      formalLatched: false,
      arrived: false,
      tapped: end!.lineIndex! - 2,
      destination: end!.lineIndex!,
      count: names.length,
      lead: 2,
      names,
    });
    expect(alert.formal).toBe(true);
    expect(alert.text).toContain("目的地宮ノ平還有 2 站");
  });
});
