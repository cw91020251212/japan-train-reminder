import { CATALOG, lineFor, sameNameRows } from "./catalog";
import { distanceM } from "./geo";
import type { MapStationPoint } from "./map-selection";

export type StationGps = { lat: number; lng: number; accuracyM: number | null };

export type StationNowCandidate = {
  point: MapStationPoint;
  company: string;
  line: string;
  /** Straight-line distance from the GPS fix, or null when there is no fix. */
  distanceM: number | null;
};

export type StationNowDecision =
  | {
      kind: "confirmed";
      candidate: StationNowCandidate;
      reason: "unique" | "nearest";
      gps: StationGps | null;
      note: string;
    }
  | {
      kind: "choose";
      candidates: StationNowCandidate[];
      gps: StationGps | null;
      note: string;
    }
  | { kind: "none"; name: string };

/** Rows at the same physical station (same name, within 150 m) share one point. */
const SAME_PLATFORM_M = 300;

function stationCoord(row: (typeof CATALOG)[number]): { lat: number; lng: number } | null {
  if (!row.pathId || row.lineIndex === null) return null;
  const station = lineFor(row.pathId)?.stations[row.lineIndex];
  return station ? { lat: station.lat, lng: station.lng } : null;
}

function pointFor(name: string, rows: typeof CATALOG): MapStationPoint | null {
  const first = rows[0];
  const coord = first ? stationCoord(first) : null;
  if (!first || !coord) return null;
  return {
    id: first.id,
    name,
    lat: coord.lat,
    lng: coord.lng,
    ids: [...new Set(rows.map((row) => row.id))],
  };
}

/**
 * Collapse same-name catalog rows into physical stations. This is what makes
 * 「同名站只有一個」 work even when several companies list the same platform.
 */
export function stationCandidates(name: string): StationNowCandidate[] {
  const rows = sameNameRows(name.trim());
  const groups: { rows: typeof CATALOG; coord: { lat: number; lng: number } }[] = [];
  for (const row of rows) {
    const coord = stationCoord(row);
    if (!coord) continue;
    const matches = groups.filter((item) => item.rows.some((member) => {
      const memberCoord = stationCoord(member);
      return !!memberCoord && distanceM(memberCoord, coord) <= SAME_PLATFORM_M;
    }));
    if (!matches.length) {
      groups.push({ rows: [row], coord });
      continue;
    }
    matches[0].rows.push(row);
    for (const extra of matches.slice(1)) {
      matches[0].rows.push(...extra.rows);
      groups.splice(groups.indexOf(extra), 1);
    }
  }
  return groups.flatMap((group) => {
    const point = pointFor(name.trim(), group.rows);
    const first = group.rows[0];
    return point && first ? [{ point, company: first.company, line: first.line, distanceM: null }] : [];
  });
}

function withDistances(candidates: StationNowCandidate[], gps: StationGps | null): StationNowCandidate[] {
  const rows = candidates.map((candidate) => ({
    ...candidate,
    distanceM: gps ? distanceM(gps, candidate.point) : null,
  }));
  rows.sort((a, b) => (a.distanceM ?? Number.POSITIVE_INFINITY) - (b.distanceM ?? Number.POSITIVE_INFINITY));
  return rows;
}

/**
 * Decide whether a photographed station name is enough to set "I am here".
 *
 * - One physical station: confirm even without GPS or with a poor fix.
 * - Several: use GPS only when the nearest one is clearly ahead of the second.
 *   A huge accuracy circle must not turn a guess into a confirmation; the user
 *   then gets the short candidate list and can tap the right one.
 */
export function decideStationNow(name: string, gps: StationGps | null): StationNowDecision {
  const candidates = withDistances(stationCandidates(name), gps);
  if (candidates.length === 0) return { kind: "none", name: name.trim() };
  if (candidates.length === 1) {
    const distance = candidates[0].distanceM;
    return {
      kind: "confirmed",
      candidate: candidates[0],
      reason: "unique",
      gps,
      note: distance === null
        ? `只有一個同名站「${name.trim()}」，定位未成功也直接確認。`
        : `只有一個同名站「${name.trim()}」，距離約 ${Math.round(distance)} 米，直接確認。`,
    };
  }

  const nearest = candidates[0];
  const second = candidates[1];
  const near = nearest.distanceM;
  const far = second.distanceM;
  const accuracy = gps?.accuracyM ?? 0;
  const clearGap = near !== null && far !== null && near <= 2000 &&
    far >= Math.max(near + 3000, near * 3) &&
    accuracy <= Math.max(2000, (far - near) / 2);

  if (clearGap && near !== null) {
    return {
      kind: "confirmed",
      candidate: nearest,
      reason: "nearest",
      gps,
      note: `同名站有多個，但「${name.trim()}」最近的一個約 ${Math.round(near)} 米，明顯近過其餘同名站，直接確認。`,
    };
  }

  return {
    kind: "choose",
    candidates,
    gps,
    note: gps
      ? `同名站有多個，定位只作參考，未能確定是哪一個。請揀你而家嗰個。`
      : `定位未成功，但同名站有多個。請直接揀你而家嗰個，唔會因為冇 GPS 就放棄。`,
  };
}
