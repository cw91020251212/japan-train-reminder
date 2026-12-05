import { CATALOG, stationPoint, type CatalogStation } from "./catalog";
import { distanceM } from "./geo";
import { transferGroup } from "./transfer-options";
import { autoRouteLineColor } from "./line-color";

const MAX_WALK_M = 800;
const MAX_DIAGRAM_STOPS = 4;

export type RouteFailureKind =
  | "missing-data"
  | "same-line-gap"
  | "no-interchange"
  | "too-many-transfers"
  | "data-gap"
  | "service-skip";

export type FailureStation = {
  name: string;
  endpoint: boolean;
  index: number;
};

export type FailureLine = {
  company: string;
  line: string;
  color: string;
  endpoint: string;
  stations: FailureStation[];
  totalStops: number;
  hiddenStops: number;
};

export type FailureApproach = {
  from: string;
  to: string;
  distanceM: number;
};

export type RouteFailure = {
  kind: RouteFailureKind;
  title: string;
  detail: string;
  hint: string;
  origin: FailureLine | null;
  destination: FailureLine | null;
  approach: FailureApproach | null;
  minTransfers: number | null;
  linePath: string[] | null;
};

type LineEdge = {
  to: string;
  kind: "continue" | "transfer";
  station: CatalogStation;
  distanceM: number;
};

type LineGraph = Map<string, LineEdge[]>;

type LinePathResult = {
  transfers: number;
  pathIds: string[];
  lines: string[];
  transferStations: string[];
};

type Candidate = {
  origin: CatalogStation;
  destination: CatalogStation;
  minTransfers: number | null;
  path: LinePathResult | null;
  approach: FailureApproach | null;
  samePath: boolean;
};

let graphCache: LineGraph | null = null;
let rowsByPathCache: Map<string, CatalogStation[]> | null = null;

function rowsByPath(): Map<string, CatalogStation[]> {
  if (rowsByPathCache) return rowsByPathCache;
  const map = new Map<string, CatalogStation[]>();
  for (const row of CATALOG) {
    if (!row.pathId || row.lineIndex === null) continue;
    const list = map.get(row.pathId) ?? [];
    list.push(row);
    map.set(row.pathId, list);
  }
  for (const list of map.values()) list.sort((a, b) => (a.lineIndex ?? 0) - (b.lineIndex ?? 0));
  rowsByPathCache = map;
  return map;
}

function addEdge(graph: LineGraph, from: string, edge: LineEdge) {
  const list = graph.get(from) ?? [];
  if (!list.some((item) => item.to === edge.to && item.kind === edge.kind && item.station.id === edge.station.id)) {
    list.push(edge);
  }
  graph.set(from, list);
}

function grouped<T>(items: T[], keyOf: (item: T) => string | null): T[][] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return [...map.values()];
}

function buildLineGraph(): LineGraph {
  if (graphCache) return graphCache;
  const graph: LineGraph = new Map();
  const paths = rowsByPath();
  const rows = [...paths.values()].flat();

  // Same company + line + station name: a short path break on the same line.
  for (const list of grouped(rows, (row) => `${row.company}\u0000${row.line}\u0000${row.name}`)) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.pathId === b.pathId || !a.pathId || !b.pathId) continue;
        const pa = stationPoint(a);
        const pb = stationPoint(b);
        if (!pa || !pb) continue;
        const walk = distanceM(pa, pb);
        if (walk > MAX_WALK_M) continue;
        addEdge(graph, a.pathId, { to: b.pathId, kind: "continue", station: a, distanceM: walk });
        addEdge(graph, b.pathId, { to: a.pathId, kind: "continue", station: b, distanceM: walk });
      }
    }
  }

  // Same company paths that meet at a terminal station name (through service).
  const endpoints: CatalogStation[] = [];
  for (const list of paths.values()) {
    if (list.length) {
      endpoints.push(list[0], list[list.length - 1]);
    }
  }
  for (const list of grouped(endpoints, (row) => `${row.company}\u0000${row.name}`)) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.pathId === b.pathId || !a.pathId || !b.pathId) continue;
        const pa = stationPoint(a);
        const pb = stationPoint(b);
        if (!pa || !pb) continue;
        const walk = distanceM(pa, pb);
        if (walk > MAX_WALK_M) continue;
        addEdge(graph, a.pathId, { to: b.pathId, kind: "continue", station: a, distanceM: walk });
        addEdge(graph, b.pathId, { to: a.pathId, kind: "continue", station: b, distanceM: walk });
      }
    }
  }

  // Different lines at the same named / aliased interchange within 800 m.
  for (const list of grouped(rows, (row) => transferGroup(row.name))) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.pathId === b.pathId || !a.pathId || !b.pathId) continue;
        if (a.company === b.company && a.line === b.line) continue;
        const pa = stationPoint(a);
        const pb = stationPoint(b);
        if (!pa || !pb) continue;
        const walk = distanceM(pa, pb);
        if (walk > MAX_WALK_M) continue;
        addEdge(graph, a.pathId, { to: b.pathId, kind: "transfer", station: a, distanceM: walk });
        addEdge(graph, b.pathId, { to: a.pathId, kind: "transfer", station: b, distanceM: walk });
      }
    }
  }

  graphCache = graph;
  return graph;
}

function lineLabel(pathId: string): string | null {
  const row = rowsByPath().get(pathId)?.[0];
  return row ? `${row.company} · ${row.line}` : null;
}

function shortestLinePath(fromPath: string, toPath: string): LinePathResult | null {
  const graph = buildLineGraph();
  const dist = new Map<string, number>([[fromPath, 0]]);
  const prev = new Map<string, { path: string; edge: LineEdge }>();
  const queue: string[] = [fromPath];

  while (queue.length) {
    const path = queue.shift()!;
    const base = dist.get(path) ?? 0;
    for (const edge of graph.get(path) ?? []) {
      const weight = edge.kind === "transfer" ? 1 : 0;
      const next = base + weight;
      if (next >= (dist.get(edge.to) ?? Infinity)) continue;
      dist.set(edge.to, next);
      prev.set(edge.to, { path, edge });
      if (weight === 0) queue.unshift(edge.to);
      else queue.push(edge.to);
    }
  }

  if (!dist.has(toPath)) return null;
  const pathIds: string[] = [];
  const transferStations: string[] = [];
  let cursor = toPath;
  while (cursor !== fromPath) {
    const step = prev.get(cursor);
    if (!step) return null;
    pathIds.push(cursor);
    if (step.edge.kind === "transfer") transferStations.push(step.edge.station.name);
    cursor = step.path;
  }
  pathIds.push(fromPath);
  pathIds.reverse();
  transferStations.reverse();

  const lines: string[] = [];
  for (const pathId of pathIds) {
    const label = lineLabel(pathId);
    if (label && lines[lines.length - 1] !== label) lines.push(label);
  }
  return { transfers: dist.get(toPath) ?? 0, pathIds, lines, transferStations };
}

function closestApproach(originPath: string, destinationPath: string): FailureApproach | null {
  const a = rowsByPath().get(originPath) ?? [];
  const b = rowsByPath().get(destinationPath) ?? [];
  let best: { from: CatalogStation; to: CatalogStation; distanceM: number } | null = null;
  for (const x of a) {
    const px = stationPoint(x);
    if (!px) continue;
    for (const y of b) {
      const py = stationPoint(y);
      if (!py) continue;
      const d = distanceM(px, py);
      if (!best || d < best.distanceM) best = { from: x, to: y, distanceM: d };
    }
  }
  return best ? { from: best.from.name, to: best.to.name, distanceM: best.distanceM } : null;
}

function nearestIndexOnPath(pathId: string, otherPathId: string, fromIndex: number): number {
  const rows = rowsByPath().get(pathId) ?? [];
  const other = rowsByPath().get(otherPathId) ?? [];
  let bestIndex = fromIndex;
  let bestDistance = Infinity;
  for (let i = 0; i < rows.length; i += 1) {
    const p = stationPoint(rows[i]);
    if (!p) continue;
    for (const row of other) {
      const q = stationPoint(row);
      if (!q) continue;
      const d = distanceM(p, q);
      if (d < bestDistance) {
        bestDistance = d;
        bestIndex = i;
      }
    }
  }
  return bestIndex;
}

function buildFailureLine(endpoint: CatalogStation, otherPathId: string): FailureLine | null {
  if (!endpoint.pathId || endpoint.lineIndex === null) return null;
  const rows = rowsByPath().get(endpoint.pathId) ?? [];
  if (!rows.length) return null;
  // Catalog lineIndex can disagree with the stored path order on a few long
  // paths. Locate the exact row in the path first, so the diagram never labels
  // the boarding station with a neighbouring station's name.
  const found = rows.findIndex((row) => row.id === endpoint.id);
  const startIndex = found >= 0 ? found : rows.findIndex((row) => row.name === endpoint.name);
  const safeStart = startIndex >= 0 ? startIndex : Math.max(0, Math.min(rows.length - 1, endpoint.lineIndex));
  const nearest = nearestIndexOnPath(endpoint.pathId, otherPathId, safeStart);
  let direction = nearest >= safeStart ? 1 : -1;
  if (safeStart + direction < 0 || safeStart + direction >= rows.length) direction *= -1;

  const stations: FailureStation[] = [];
  for (let step = 0; step < MAX_DIAGRAM_STOPS; step += 1) {
    const index = safeStart + direction * step;
    if (index < 0 || index >= rows.length) break;
    stations.push({ name: rows[index].name, endpoint: step === 0, index });
  }
  if (!stations.length) return null;
  return {
    company: endpoint.company,
    line: endpoint.line,
    color: autoRouteLineColor(endpoint.company, endpoint.line),
    endpoint: endpoint.name,
    stations,
    totalStops: rows.length,
    hiddenStops: Math.max(0, rows.length - stations.length),
  };
}

export function formatRouteDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} 米`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} 公里`;
}

function missingDataFailure(originRows: CatalogStation[], destinationRows: CatalogStation[]): RouteFailure {
  const origin = originRows.find((row) => row.pathId && row.lineIndex !== null) ?? null;
  const destination = destinationRows.find((row) => row.pathId && row.lineIndex !== null) ?? null;
  const name = !origin ? originRows[0]?.name ?? "上車站" : destinationRows[0]?.name ?? "落車站";
  return {
    kind: "missing-data",
    title: "呢個站未有完整路線資料",
    detail: `「${name}」未連到站序資料，程式冇辦法判斷佢同其他站點樣接。`,
    hint: "可以改揀另一個同名站，或者喺地圖揀站再試。",
    origin: origin && destination ? buildFailureLine(origin, destination.pathId!) : null,
    destination: destination && origin ? buildFailureLine(destination, origin.pathId!) : null,
    approach: null,
    minTransfers: null,
    linePath: null,
  };
}

function missingLineDataFailure(origin: CatalogStation, destination: CatalogStation): RouteFailure {
  const known = origin.pathId && origin.lineIndex !== null ? origin : destination;
  const missing = known.id === origin.id ? destination : origin;
  const otherPath = known.pathId ?? missing.pathId ?? "";
  return {
    kind: "missing-data",
    title: "呢條線嘅站序資料未齊",
    detail: `「${missing.name}」喺「${known.line}」有站，但站序資料未連上，所以砌唔到直達車程。`,
    hint: "可以改揀同一條線另一個站，或者喺地圖揀站再試。",
    origin: origin.pathId && origin.lineIndex !== null ? buildFailureLine(origin, otherPath) : null,
    destination: destination.pathId && destination.lineIndex !== null ? buildFailureLine(destination, otherPath) : null,
    approach: null,
    minTransfers: null,
    linePath: [known.line],
  };
}

function makeFailure(candidate: Candidate, serviceSkip: boolean): RouteFailure {
  const { origin, destination, minTransfers, path, approach, samePath } = candidate;
  const originLine = buildFailureLine(origin, destination.pathId!);
  const destinationLine = buildFailureLine(destination, origin.pathId!);
  const base = {
    origin: originLine,
    destination: destinationLine,
    approach,
    minTransfers,
    linePath: path?.lines ?? null,
  };

  if (serviceSkip) {
    return {
      ...base,
      kind: "service-skip",
      title: "呢班車唔停你揀嘅落車站",
      detail: "票面列車種類同目的站停站唔吻合，不能當作直達。",
      hint: "請核對車次或落車站；如果實際要轉車，可以改用轉線設定。",
    };
  }

  if (samePath) {
    return {
      ...base,
      kind: "same-line-gap",
      title: "同一條線，站序接唔埋",
      detail: `兩站都喺「${origin.line}」，但現有站序／路線形狀資料砌唔出完整車程。`,
      hint: "可以改揀同一條線另一班車嘅落車站，或者喺中間站分兩段開始。",
    };
  }

  if (minTransfers === null) {
    const distanceText = approach
      ? `兩條線最近嘅站係「${approach.from}」同「${approach.to}」，相距約 ${formatRouteDistance(approach.distanceM)}，${approach.distanceM > MAX_WALK_M ? `超過 ${MAX_WALK_M} 米步行轉車範圍。` : "但站名／轉車資料未對上，程式未能確認可以轉乘。"}`
      : "兩條線喺資料入面冇交會站。";
    return {
      ...base,
      kind: "no-interchange",
      title: "呢兩條線駁唔埋",
      detail: `上車線係「${origin.line}」，落車線係「${destination.line}」。${distanceText}`,
      hint: "可以改揀同一條線嘅落車站；如果實際要轉車，喺轉車站落車後再開始第二段。",
    };
  }

  if (minTransfers > 2) {
    return {
      ...base,
      kind: "too-many-transfers",
      title: `要轉 ${minTransfers} 次，超過程式上限`,
      detail: `最短要轉 ${minTransfers} 次${path?.lines.length ? `：${path.lines.join(" → ")}` : ""}。程式最多支援 2 次轉車。`,
      hint: "可以喺中途轉車站分開兩段行程，或者改揀較近嘅落車站。",
    };
  }

  return {
    ...base,
    kind: "data-gap",
    title: "路線接得埋，但砌唔出完整車程",
    detail: `最短要轉 ${minTransfers} 次${path?.lines.length ? `（${path.lines.join(" → ")}）` : ""}，但中間有站序資料缺口。`,
    hint: "可以喺轉車站分兩段開始，或者改揀另一條線嘅落車站。",
  };
}

/**
 * Explain why no alertable journey can be built. It deliberately distinguishes
 * "the lines never meet in the data" from "a connection exists but needs more
 * than the two-transfer limit" and from incomplete station-order data.
 */
export function explainRouteFailure(
  originRows: readonly CatalogStation[],
  destinationRows: readonly CatalogStation[],
  options?: { serviceSkip?: boolean },
): RouteFailure {
  const origins = [...new Map(originRows.map((row) => [row.id, row])).values()];
  const destinations = [...new Map(destinationRows.map((row) => [row.id, row])).values()];
  const usableOrigins = origins.filter((row) => row.pathId && row.lineIndex !== null);
  const usableDestinations = destinations.filter((row) => row.pathId && row.lineIndex !== null);
  if (!usableOrigins.length || !usableDestinations.length) {
    return missingDataFailure(origins, destinations);
  }

  // A station can exist on the same line but have no linked station order.
  // That is a data gap on a known direct line, not a five-transfer detour.
  for (const origin of origins) {
    for (const destination of destinations) {
      if (origin.company !== destination.company || origin.line !== destination.line) continue;
      const originLinked = Boolean(origin.pathId && origin.lineIndex !== null);
      const destinationLinked = Boolean(destination.pathId && destination.lineIndex !== null);
      if (originLinked !== destinationLinked) return missingLineDataFailure(origin, destination);
    }
  }

  let best: Candidate | null = null;
  for (const origin of usableOrigins) {
    for (const destination of usableDestinations) {
      const samePath = origin.pathId === destination.pathId;
      const path = samePath ? null : shortestLinePath(origin.pathId!, destination.pathId!);
      const approach = closestApproach(origin.pathId!, destination.pathId!);
      const candidate: Candidate = {
        origin,
        destination,
        minTransfers: samePath ? 0 : path?.transfers ?? null,
        path,
        approach,
        samePath,
      };
      const better = !best
        || (candidate.minTransfers ?? Infinity) < (best.minTransfers ?? Infinity)
        || ((candidate.minTransfers ?? Infinity) === (best.minTransfers ?? Infinity)
          && (candidate.approach?.distanceM ?? Infinity) < (best.approach?.distanceM ?? Infinity));
      if (better) best = candidate;
    }
  }

  return best ? makeFailure(best, Boolean(options?.serviceSkip)) : missingDataFailure(origins, destinations);
}

/** Number of stations shown on one side of the gap diagram. */
export function failureDiagramStopCount(): number {
  return MAX_DIAGRAM_STOPS;
}

