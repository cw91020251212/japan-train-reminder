import { describe, expect, it } from "vitest";
import { getHkStop, HK_LINES, planHkRoute } from "./hk-mtr";

function stop(lineId: string, name: string) {
  const line = HK_LINES.find((item) => item.id === lineId);
  const index = line?.stations.indexOf(name) ?? -1;
  if (index < 0) throw new Error(`Missing ${name} on ${lineId}`);
  return getHkStop(lineId, index)!;
}

describe("Hong Kong MTR routes", () => {
  it("contains all 12 line and branch paths from the public interface", () => {
    expect(HK_LINES).toHaveLength(12);
    expect(HK_LINES.find((line) => line.id === "TML-DT")?.stations).toHaveLength(27);
    expect(HK_LINES.find((line) => line.id === "TKL-TKS-DT")?.stations[0]).toBe("康城");
  });

  it("uses Admiralty and Hung Hom for North Point to Tuen Mun", () => {
    const legs = planHkRoute(stop("ISL-DT", "北角"), stop("TML-DT", "屯門"));
    expect(legs?.map((leg) => leg.line.id)).toEqual(["ISL-DT", "EAL-DT", "TML-DT"]);
    expect(legs?.slice(0, -1).map((leg) => leg.stops.at(-1)?.name)).toEqual(["金鐘", "紅磡"]);
    expect(legs?.at(-1)?.stops.at(-1)?.name).toBe("屯門");
  });

  it("chooses a one-transfer route at Kowloon Tong", () => {
    const legs = planHkRoute(stop("KTL-DT", "九龍塘"), stop("EAL-DT", "大學"));
    expect(legs?.map((leg) => leg.line.id)).toEqual(["KTL-DT", "EAL-DT"]);
    expect(legs?.[0].stops.at(-1)?.name).toBe("九龍塘");
  });

  it("follows the selected line in reverse when needed", () => {
    const leg = planHkRoute(stop("EAL-DT", "金鐘"), stop("EAL-DT", "羅湖"))?.[0];
    expect(leg?.stops[0].name).toBe("金鐘");
    expect(leg?.stops.at(-1)?.name).toBe("羅湖");
  });

  it("does not invent a route beyond two transfers", () => {
    expect(planHkRoute(stop("ISL-DT", "北角"), stop("DRL-DT", "迪士尼"))).toBeNull();
  });

  it("rejects stale or mismatched station selections", () => {
    const wrong = { ...stop("ISL-DT", "北角"), name: "錯誤車站" };
    expect(planHkRoute(wrong, stop("TML-DT", "屯門"))).toBeNull();
  });
});
