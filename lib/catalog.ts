import { pointAtChainage, projectOntoLine, type LineGeom, type LineVertex } from "./geo";
import { publishedGapSeconds } from "./timetable";
import type { Grade, GradeReason } from "./grade";
import type { Fix } from "./matcher";
import catalogJson from "../data/n02-catalog.json";
import pathsJson from "../data/n02-paths.json";
import summaryJson from "../data/n02-summary.json";

export type CatalogStation = {
  id: string;
  name: string;
  company: string;
  line: string;
  grade: Grade;
  reason: GradeReason;
  rideable: boolean;
  pathId: string | null;
  lineIndex: number | null;
};

type StoredPath = {
  id: string;
  company: string;
  line: string;
  stations: { name: string; lat: number; lng: number }[];
  vertices: [number, number, number][];
};

export const CATALOG = catalogJson as CatalogStation[];

let cachedNames: string[] | null = null;

/** Unique station names, longest first, for matching OCR text. */
export function stationNamesByLength(): string[] {
  if (cachedNames) return cachedNames;
  cachedNames = [...new Set(CATALOG.map((station) => station.name))].sort((a, b) => b.length - a.length);
  return cachedNames;
}
const PATHS = pathsJson as StoredPath[];
const byId = new Map(PATHS.map((path) => [path.id, path]));

export const COVERAGE = summaryJson;

export const ATTRIBUTION =
  "国土交通省「国土数値情報（鉄道データ）」2025年度、基準日 2025-12-31、取得 2026-11-24、CC BY 4.0、https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html。加工：車站取月台線中點，路線段接成折線，不是國土交通省原產品。";

const SEARCH_CAP = 40;

export type StartMode = "auto" | "warn" | "blocked";

/** Class A starts immediately. Class B needs a warning. Underground C uses station-order estimation. */
export function startMode(station: CatalogStation): StartMode {
  if (station.pathId === null || station.lineIndex === null || station.lineIndex < 2) return "blocked";
  // Underground and tunnel sections still have a known line order. GPS may be
  // missing there, but the trip can start and the matcher estimates between
  // stations instead of forcing manual taps.
  if (station.grade === "C" && (station.reason === "subway" || station.reason === "tunnel")) return "auto";
  if (station.grade === "A" && station.rideable) return "auto";
  if (station.grade === "B" && (station.reason === "dense" || station.reason === "parallel")) return "warn";
  return "blocked";
}

export function stationsOnPath(pathId: string): CatalogStation[] {
  return CATALOG.filter((station) => station.pathId === pathId).sort(
    (a, b) => (a.lineIndex ?? 0) - (b.lineIndex ?? 0),
  );
}

/** Physical point for a catalog row; used by transfer walking distances. */
export function stationPoint(station: CatalogStation): { lat: number; lng: number } | null {
  if (!station.pathId || station.lineIndex === null) return null;
  return byId.get(station.pathId)?.stations[station.lineIndex] ?? null;
}

export function sameNameRows(name: string): CatalogStation[] {
  return CATALOG.filter((station) => station.name === name);
}

/** Exact OCR matches are not truncated; same-name rows still need confirmation. */
export function searchStationsExact(name: string): CatalogStation[] {
  return sameNameRows(name.trim());
}

export function stationSearchHasMore(query: string): boolean {
  const q = query.trim();
  if (!q) return false;
  let count = 0;
  for (const station of CATALOG) {
    if (station.name.includes(q) && ++count > SEARCH_CAP) return true;
  }
  return false;
}

export function searchStations(query: string): CatalogStation[] {
  const q = query.trim();
  if (!q) return [];
  return CATALOG.filter((station) => station.name.includes(q))
    .sort((a, b) => {
      const rank = (station: CatalogStation) => station.name === q ? 0 : station.name.startsWith(q) ? 1 : 2;
      return rank(a) - rank(b) || a.name.localeCompare(b.name, "ja") || a.company.localeCompare(b.company, "ja") || a.line.localeCompare(b.line, "ja");
    })
    .slice(0, SEARCH_CAP);
}

export function lineFor(pathId: string): LineGeom | null {
  const path = byId.get(pathId);
  if (!path) return null;
  const vertices: LineVertex[] = path.vertices.map(([lng, lat, alongM]) => ({ lng, lat, alongM }));
  const stations = path.stations;
  const shell: LineGeom = {
    stations,
    chainageM: stations.map(() => 0),
    radiusM: stations.map(() => 0),
    gapSeconds: publishedGapSeconds(path.id, stations.length) ?? stations.slice(0, -1).map(() => 180),
    vertices,
  };
  const chainageM = stations.map((station) => projectOntoLine(station, shell).alongM);
  const radiusM = chainageM.map((c, i) => {
    const gaps: number[] = [];
    if (i > 0) gaps.push(c - chainageM[i - 1]);
    if (i < chainageM.length - 1) gaps.push(chainageM[i + 1] - c);
    return Math.min(250, 0.35 * Math.min(...gaps));
  });
  return { ...shell, chainageM, radiusM };
}

export function playbackFixes(line: LineGeom, stepM: number, intervalMs: number, startMs: number): Fix[] {
  const total =
    line.vertices && line.vertices.length >= 2
      ? line.vertices[line.vertices.length - 1].alongM
      : line.chainageM[line.chainageM.length - 1];
  const fixes: Fix[] = [];
  let index = 0;
  for (let along = 0; along <= total + 0.1; along += stepM) {
    const at = pointAtChainage(line, Math.min(along, total));
    fixes.push({ lat: at.lat, lng: at.lng, accuracyM: 15, atMs: startMs + index * intervalMs });
    index += 1;
  }
  return fixes;
}
