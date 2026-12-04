import { describe, expect, it } from "vitest";
import { decideStationNow, stationCandidates } from "./station-now";

describe("photo station name -> I am here", () => {
  it("confirms the only physical 新宿 station even when GPS failed", () => {
    const candidates = stationCandidates("新宿");
    expect(candidates).toHaveLength(1);
    const decision = decideStationNow("新宿", null);
    expect(decision.kind).toBe("confirmed");
    if (decision.kind === "confirmed") {
      expect(decision.reason).toBe("unique");
      expect(decision.candidate.point.name).toBe("新宿");
    }
  });

  it("confirms the nearest same-name station when GPS clearly favours it", () => {
    const candidates = stationCandidates("市役所前");
    expect(candidates.length).toBeGreaterThan(1);
    const first = candidates[0];
    const decision = decideStationNow("市役所前", {
      lat: first.point.lat,
      lng: first.point.lng,
      accuracyM: 50,
    });
    expect(decision.kind).toBe("confirmed");
    if (decision.kind === "confirmed") {
      expect(decision.reason).toBe("nearest");
      expect(decision.candidate.point.id).toBe(first.point.id);
    }
  });

  it("lists every same-name candidate when GPS failed instead of giving up", () => {
    const candidates = stationCandidates("市役所前");
    const decision = decideStationNow("市役所前", null);
    expect(decision.kind).toBe("choose");
    if (decision.kind === "choose") {
      expect(decision.candidates).toHaveLength(candidates.length);
      expect(decision.note).toContain("唔會因為冇 GPS 就放棄");
    }
  });

  it("does not turn a very poor fix into a guess between same-name stations", () => {
    const candidates = stationCandidates("市役所前");
    const first = candidates[0];
    const second = candidates[1];
    const decision = decideStationNow("市役所前", {
      lat: (first.point.lat + second.point.lat) / 2,
      lng: (first.point.lng + second.point.lng) / 2,
      accuracyM: 5000,
    });
    expect(decision.kind).toBe("choose");
  });

  it("returns none for a name that is not in the catalog", () => {
    expect(decideStationNow("唔存在的站", null)).toEqual({ kind: "none", name: "唔存在的站" });
  });
});
