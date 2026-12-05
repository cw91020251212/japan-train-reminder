import { describe, expect, it } from "vitest";
import { searchStationsExact } from "./catalog";
import { explainRouteFailure, formatRouteDistance } from "./route-failure";

describe("route failure explanations", () => {
  it("says two lines never meet and gives the nearest station distance", () => {
    const failure = explainRouteFailure(searchStationsExact("品川"), searchStationsExact("青梅"));
    expect(failure.kind).toBe("no-interchange");
    expect(failure.title).toContain("駁唔埋");
    expect(failure.origin?.stations[0]).toMatchObject({ name: "品川", endpoint: true });
    expect(failure.destination?.stations[0]).toMatchObject({ name: "青梅", endpoint: true });
    expect(failure.approach?.distanceM).toBeGreaterThan(800);
    expect(failure.detail).toContain("超過 800 米");
    expect(failure.hint).toContain("改揀");
  });

  it("says the shortest path needs more than the three-transfer limit", () => {
    const failure = explainRouteFailure(searchStationsExact("青森"), searchStationsExact("松山"));
    expect(failure.kind).toBe("too-many-transfers");
    expect(failure.minTransfers).toBeGreaterThan(3);
    expect(failure.title).toContain(String(failure.minTransfers));
    expect(failure.linePath?.length).toBeGreaterThan(1);
    expect(failure.detail).toContain("最多支援 3 次");
  });

  it("detects a known line whose station-order row is not linked", () => {
    const failure = explainRouteFailure(searchStationsExact("品川"), searchStationsExact("京都"));
    expect(failure.kind).toBe("missing-data");
    expect(failure.title).toContain("站序資料未齊");
    expect(failure.detail).toContain("東海道新幹線");
    expect(failure.linePath).toEqual(["東海道新幹線"]);
  });

  it("distinguishes a data gap from a missing interchange", () => {
    const failure = explainRouteFailure(searchStationsExact("新宿"), searchStationsExact("所沢"));
    expect(failure.kind).toBe("data-gap");
    expect(failure.minTransfers).toBe(1);
    expect(failure.linePath?.join(" ")).toContain("山手線");
    expect(failure.linePath?.join(" ")).toContain("西武鉄道");
    expect(failure.hint).toContain("分兩段");
  });

  it("labels a service that does not stop at the destination", () => {
    const failure = explainRouteFailure(searchStationsExact("小田原"), searchStationsExact("名古屋"), { serviceSkip: true });
    expect(failure.kind).toBe("service-skip");
    expect(failure.title).toContain("唔停");
    expect(failure.origin?.stations.length).toBeLessThanOrEqual(3);
    expect(failure.destination?.stations.length).toBeLessThanOrEqual(3);
  });

  it("formats metres and kilometres for the diagram", () => {
    expect(formatRouteDistance(350)).toBe("350 米");
    expect(formatRouteDistance(1500)).toBe("1.5 公里");
    expect(formatRouteDistance(825000)).toBe("825 公里");
  });
});
