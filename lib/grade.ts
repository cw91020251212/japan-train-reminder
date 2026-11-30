export type Grade = "A" | "B" | "C";

export type GradeReason = "auto" | "dense" | "parallel" | "subway" | "tunnel" | "order" | "loop" | "short";

/** Class A needs a simple surface path. Subway, tunnel, and broken order outrank spacing. */
export function gradePath(input: {
  stationCount: number;
  minGapM: number;
  buffersOverlap: boolean;
  subway: boolean;
  tunnel: boolean;
  parallel: boolean;
  ordered: boolean;
  loop: boolean;
}): { grade: Grade; reason: GradeReason } {
  if (input.stationCount < 3) return { grade: "C", reason: "short" };
  if (input.subway) return { grade: "C", reason: "subway" };
  if (input.tunnel) return { grade: "C", reason: "tunnel" };
  if (input.loop || !input.ordered) return { grade: "C", reason: input.loop ? "loop" : "order" };
  if (input.minGapM < 1000 || input.buffersOverlap) return { grade: "B", reason: "dense" };
  if (input.parallel) return { grade: "B", reason: "parallel" };
  return { grade: "A", reason: "auto" };
}

export const REASON_LABEL: Record<GradeReason, string> = {
  auto: "可自動提醒",
  dense: "站距不足 1 公里，定位可能對錯線",
  parallel: "與其他路線長距離平行，定位可能對錯線",
  subway: "地下鐵，不自動提醒",
  tunnel: "這段有長隧道，不自動提醒",
  order: "路線分歧，排序不穩定",
  loop: "環狀線，不自動提醒",
  short: "站數不足，不能提醒",
};
