import { lineFor, stationsOnPath, type CatalogStation } from "./catalog";
import { distanceM } from "./geo";

/**
 * Different operators often give the same interchange complex different names.
 * Only list pairs that are genuinely walkable; the 800 m check still applies.
 */
const TRANSFER_GROUP: Record<string, string> = {
  "大阪": "梅田",
  "梅田": "梅田",
  "大阪梅田": "梅田",
  "東梅田": "梅田",
  "西梅田": "梅田",
  "難波": "難波",
  "大阪難波": "難波",
  "なんば": "難波",
  "JR難波": "難波",
  "新宿": "新宿",
  "新宿西口": "新宿",
  "名古屋": "名古屋",
  "名鉄名古屋": "名古屋",
  "三宮": "三宮",
  "神戸三宮": "三宮",
  "三ノ宮": "三宮",
  "上野": "上野",
  "京成上野": "上野",
  "上野御徒町": "上野",
  "日本橋": "日本橋",
  "近鉄日本橋": "日本橋",
  "天神": "天神",
  "天神南": "天神",
  "西鉄福岡（天神）": "天神",
};

export function transferGroup(name: string): string {
  return TRANSFER_GROUP[name] ?? name;
}

export type SharedTransferOption = {
  /** Station on the line the user is riding now. */
  station: CatalogStation;
  /** Destination row on the next line; already the user's chosen destination. */
  next: CatalogStation;
  company: string;
  line: string;
  distanceM: number;
  /** False when the transfer is too close to the line start to alert two stops before. */
  alertable: boolean;
};

/**
 * Find stations where the current line and the destination line meet.
 *
 * This is deliberately a list, not a guess: the same pair of lines can meet at
 * several stations, and which one is ahead depends on the train direction.
 * The user taps the one their train will reach.
 */
export function sharedTransferOptions(
  riding: CatalogStation | null,
  destination: CatalogStation | null,
  maxWalkM = 800,
): SharedTransferOption[] {
  if (!riding?.pathId || !destination?.pathId || riding.pathId === destination.pathId) return [];
  const destinationRows = stationsOnPath(destination.pathId);
  if (!destinationRows.length) return [];
  const options: SharedTransferOption[] = [];
  for (const station of stationsOnPath(riding.pathId)) {
    if (station.name === destination.name || !station.pathId) continue;
    const matches = destinationRows
      .filter((row) => row.name === station.name || transferGroup(row.name) === transferGroup(station.name))
      .map((row) => {
        const a = lineFor(station.pathId!)?.stations[station.lineIndex ?? -1];
        const b = lineFor(row.pathId!)?.stations[row.lineIndex ?? -1];
        return { row, distance: a && b ? distanceM(a, b) : Infinity };
      })
      .filter(({ distance }) => distance <= maxWalkM);
    if (!matches.length) continue;
    const nearest = matches.reduce((best, item) => item.distance < best.distance ? item : best);
    options.push({
      station,
      next: destination,
      company: station.company,
      line: station.line,
      distanceM: nearest.distance,
      alertable: (station.lineIndex ?? 0) >= 2,
    });
  }
  return options;
}
