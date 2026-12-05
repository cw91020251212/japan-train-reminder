import { CATALOG, lineFor, searchStationsExact, stationsOnPath, type CatalogStation } from "./catalog";
import { pointAtChainage, type LineGeom, type LineVertex } from "./geo";
import type { OcrMatch } from "./ocr-match";
import { explainRouteFailure, type RouteFailure } from "./route-failure";

export type JourneyOption = {
  key: string;
  origin: CatalogStation;
  destination: CatalogStation;
  /** Oriented, clipped infrastructure geometry, including non-calling stations. */
  baseLine: LineGeom;
  rows: CatalogStation[];
  direction: "forward" | "reverse";
  officialStops: string[] | null;
  serviceName: string | null;
  /** Same-company path chain; absent means the origin path only. */
  pathIds?: string[];
};

export type JourneyProposal = {
  originName: string | null;
  destinationName: string | null;
  options: JourneyOption[];
  reason: "need-origin" | "need-destination" | "same-station" | "coverage-unavailable" | "service-does-not-stop" | null;
  /** Populated when reason is coverage-unavailable or service-does-not-stop. */
  failure: RouteFailure | null;
};

export type TicketJourney = {
  option: JourneyOption;
  /** Calling stations in travel order; vertices still contain the full track shape. */
  line: LineGeom;
  rows: CatalogStation[];
  destinationIndex: number;
  triggerIndex: number;
  startMode: "auto" | "warn" | "blocked";
  stopProof: "official" | "user-confirmed";
};

// Physical station order and service patterns (not an individual train timetable):
// https://travel.jr-central.co.jp/plan/tokushu/shinkansen/station/
// https://www.jre-travel.com/article/00320/
const TOKAIDO = [
  "東京", "品川", "新横浜", "小田原", "熱海", "三島", "新富士", "静岡", "掛川",
  "浜松", "豊橋", "三河安城", "名古屋", "岐阜羽島", "米原", "京都", "新大阪",
];
const NOZOMI = new Set(["東京", "品川", "新横浜", "名古屋", "京都", "新大阪"]);
const SHINKANSEN_LINES = new Set(["東海道新幹線", "山陽新幹線"]);
const originalById = new Map(CATALOG.map((row) => [row.id, row]));
const LEAD_STOPS = 2;

type ChainPart = { line: LineGeom; rows: CatalogStation[] };
type EndpointRef = { pathId: string; index: number };

const PATH_IDS_BY_COMPANY = (() => {
  const map = new Map<string, Set<string>>();
  for (const row of CATALOG) {
    if (!row.pathId) continue;
    const paths = map.get(row.company) ?? new Set<string>();
    paths.add(row.pathId);
    map.set(row.company, paths);
  }
  return map;
})();

const ENDPOINTS_BY_NAME = (() => {
  const map = new Map<string, EndpointRef[]>();
  for (const paths of PATH_IDS_BY_COMPANY.values()) {
    for (const pathId of paths) {
      const rows = stationsOnPath(pathId);
      if (rows.length < 2) continue;
      for (const index of [0, rows.length - 1]) {
        const refs = map.get(rows[index].name) ?? [];
        refs.push({ pathId, index });
        map.set(rows[index].name, refs);
      }
    }
  }
  return map;
})();

function sharedEndpointName(a: CatalogStation[], b: CatalogStation[]): string | null {
  if (!a.length || !b.length) return null;
  const aNames = new Set([a[0].name, a[a.length - 1].name]);
  const common = [...new Set([b[0].name, b[b.length - 1].name].filter((name) => aNames.has(name)))];
  return common.length === 1 ? common[0] : null;
}

/** Find a short chain of same-company paths that meet at shared terminal stations. */
function findPathChain(origin: CatalogStation, destination: CatalogStation): string[] | null {
  if (!origin.pathId || !destination.pathId || origin.pathId === destination.pathId ||
      origin.company !== destination.company) return null;
  const allowed = PATH_IDS_BY_COMPANY.get(origin.company);
  if (!allowed || !allowed.has(destination.pathId)) return null;
  const queue: string[][] = [[origin.pathId]];
  const seen = new Set<string>([origin.pathId]);
  while (queue.length) {
    const chain = queue.shift()!;
    if (chain.length >= 4) continue;
    const pathId = chain[chain.length - 1];
    const rows = stationsOnPath(pathId);
    if (rows.length < 2) continue;
    for (const index of [0, rows.length - 1]) {
      for (const ref of ENDPOINTS_BY_NAME.get(rows[index].name) ?? []) {
        if (ref.pathId === pathId || chain.includes(ref.pathId) || !allowed.has(ref.pathId)) continue;
        const next = [...chain, ref.pathId];
        if (ref.pathId === destination.pathId) return next;
        if (!seen.has(ref.pathId)) {
          seen.add(ref.pathId);
          queue.push(next);
        }
      }
    }
  }
  return null;
}

function optionFromChain(chain: string[], origin: CatalogStation, destination: CatalogStation,
  serviceName: string | null): JourneyOption | null {
  const parts: ChainPart[] = [];
  let entryIndex: number | null = origin.lineIndex;
  for (let i = 0; i < chain.length; i++) {
    const pathId = chain[i];
    const rows = stationsOnPath(pathId);
    const source = lineFor(pathId);
    if (!rows.length || !source || rows.length !== source.stations.length) return null;
    const entry = entryIndex;
    if (entry === null || entry < 0 || entry >= rows.length) return null;
    let exitIndex: number;
    if (i === chain.length - 1) {
      exitIndex = destination.lineIndex ?? -1;
    } else {
      const shared = sharedEndpointName(rows, stationsOnPath(chain[i + 1]));
      if (!shared) return null;
      exitIndex = rows.findIndex((row, index) => (index === 0 || index === rows.length - 1) && row.name === shared);
    }
    if (exitIndex < 0 || exitIndex === entry) return null;
    if (i === 0 && rows[entry].id !== origin.id) return null;
    if (i === chain.length - 1 && rows[exitIndex].id !== destination.id) return null;
    const indices: number[] = [];
    const sign = exitIndex > entry ? 1 : -1;
    for (let index = entry; ; index += sign) {
      indices.push(index);
      if (index === exitIndex) break;
    }
    const line = selectGeometry(source, indices);
    if (!line) return null;
    parts.push({ line, rows: indices.map((index) => ({ ...rows[index], lineIndex: index })) });
    if (i < chain.length - 1) {
      const nextRows = stationsOnPath(chain[i + 1]);
      const shared = sharedEndpointName(rows, nextRows);
      if (!shared) return null;
      entryIndex = nextRows.findIndex((row, index) =>
        (index === 0 || index === nextRows.length - 1) && row.name === shared);
      if (entryIndex < 0) return null;
    }
  }
  if (!parts.length) return null;
  const first = parts[0];
  const baseLine: LineGeom = {
    stations: [...first.line.stations],
    chainageM: [...first.line.chainageM],
    radiusM: [...first.line.radiusM],
    gapSeconds: [...first.line.gapSeconds],
    vertices: first.line.vertices ? [...first.line.vertices] : undefined,
  };
  const rows = [...first.rows];
  for (const part of parts.slice(1)) {
    const offset = baseLine.chainageM[baseLine.chainageM.length - 1];
    baseLine.stations.push(...part.line.stations.slice(1));
    baseLine.chainageM.push(...part.line.chainageM.slice(1).map((value) => value + offset));
    baseLine.radiusM.push(...part.line.radiusM.slice(1));
    baseLine.gapSeconds.push(...part.line.gapSeconds);
    if (baseLine.vertices && part.line.vertices) {
      baseLine.vertices.push(...part.line.vertices.slice(1).map((vertex) => ({ ...vertex, alongM: vertex.alongM + offset })));
    } else {
      baseLine.vertices = undefined;
    }
    rows.push(...part.rows.slice(1));
  }
  return {
    key: `chain:${origin.id}->${destination.id}`,
    origin: { ...origin }, destination: { ...destination }, baseLine, rows,
    direction: "forward", officialStops: null, serviceName, pathIds: chain,
  };
}

/**
 * Build one alertable leg from an ordered same-company path chain. Transfer
 * routing uses this for each leg, so a leg may span several short N02 path
 * pieces of the same line without inventing a straight station-to-station line.
 */
export function buildLegJourney(
  origin: CatalogStation,
  destination: CatalogStation,
  pathIds: string[],
): TicketJourney | null {
  if (!pathIds.length || !pathIds.includes(origin.pathId ?? "") || !pathIds.includes(destination.pathId ?? "")) return null;

  // The N02 catalog can omit intermediate rows on a long path (for example
  // 山手線 x9042). When both ends are on that path, use its full geometry and
  // synthesize the missing intermediate rows instead of rejecting the leg.
  if (origin.pathId && origin.pathId === destination.pathId &&
      origin.lineIndex !== null && destination.lineIndex !== null) {
    const source = lineFor(origin.pathId);
    if (source) {
      const pathRows = stationsOnPath(origin.pathId);
      const originAt = pathRows.findIndex((row) => row.id === origin.id);
      const destinationAt = pathRows.findIndex((row) => row.id === destination.id);
      // A few long N02 paths carry a lineIndex that is not the array index
      // (山手線 品川 is 6 but sits at index 0). Use the actual row position when
      // the path rows and geometry line up; otherwise keep the old lineIndex.
      const aligned = pathRows.length === source.stations.length &&
        originAt >= 0 && destinationAt >= 0 &&
        pathRows.every((row, index) => row.name === source.stations[index].name);
      const startAt = aligned ? originAt : origin.lineIndex;
      const endAt = aligned ? destinationAt : destination.lineIndex;
      const sign = endAt > startAt ? 1 : -1;
      const indices: number[] = [];
      for (let index = startAt; ; index += sign) {
        indices.push(index);
        if (index === endAt) break;
      }
      const line = selectGeometry(source, indices);
      if (line) {
        const known = aligned
          ? new Map(pathRows.map((row, index) => [index, row] as const))
          : new Map(pathRows.map((row) => [row.lineIndex, row] as const));
        const rows: CatalogStation[] = indices.map((index, localIndex) => {
          const row = known.get(index);
          if (row) return { ...row, lineIndex: localIndex };
          return {
            id: `${origin.pathId}:${index}`,
            name: source.stations[index].name,
            company: origin.company,
            line: origin.line,
            grade: "B",
            reason: "dense",
            rideable: false,
            pathId: origin.pathId,
            lineIndex: localIndex,
          };
        });
        const destinationIndex = rows.length - 1;
        let startMode: TicketJourney["startMode"] = "auto";
        for (const row of rows) {
          // Underground rows are grade C only because surface GPS is weak.
          // The line order still lets the matcher estimate the ride.
          if (row.grade === "C" && (row.reason === "subway" || row.reason === "tunnel")) continue;
          if (row.grade === "C") { startMode = "warn"; continue; }
          if (row.grade === "B") startMode = "warn";
        }
        const option: JourneyOption = {
          key: `leg:${origin.id}->${destination.id}`,
          origin: { ...origin }, destination: { ...destination }, baseLine: line, rows,
          direction: sign > 0 ? "forward" : "reverse", officialStops: null, serviceName: null,
          pathIds: [origin.pathId],
        };
        return {
          option, line, rows, destinationIndex, triggerIndex: destinationIndex - LEAD_STOPS,
          startMode, stopProof: "user-confirmed",
        };
      }
    }
  }

  const option = optionFromChain(pathIds, origin, destination, null);
  if (!option || option.rows.length !== option.baseLine.stations.length) return null;
  const rows = option.rows.map((row, index) => ({ ...row, lineIndex: index }));
  const destinationIndex = rows.length - 1;
  let startMode: TicketJourney["startMode"] = "auto";
  for (const row of rows) {
    const original = originalById.get(row.id);
    if (!original || original.pathId === null || original.lineIndex === null ||
        !pathIds.includes(original.pathId) || original.company !== origin.company) {
      startMode = "blocked";
      break;
    }
    if (original.grade === "C") {
      startMode = "warn";
      continue;
    }
    if (original.grade === "B" && (original.reason === "dense" || original.reason === "parallel")) {
      startMode = "warn";
      continue;
    }
    if (!(original.grade === "A" && original.reason === "auto" && original.rideable)) {
      startMode = "blocked";
      break;
    }
  }
  return {
    option: { ...option, rows, baseLine: option.baseLine },
    line: option.baseLine,
    rows,
    destinationIndex,
    triggerIndex: destinationIndex - LEAD_STOPS,
    startMode,
    stopProof: "user-confirmed",
  };
}

function serviceFamily(name: string | null): "kodama" | "hikari" | "nozomi" | null {
  // A complete train name only: OCR fragments, prose and fares never identify a service.
  const match = name?.normalize("NFKC").trim().match(/^(KODAMA|こだま|HIKARI|ひかり|NOZOMI|のぞみ)\s*\d{1,4}\s*号?$/iu);
  if (!match) return null;
  const family = match[1].toUpperCase();
  return family === "KODAMA" || family === "こだま" ? "kodama"
    : family === "HIKARI" || family === "ひかり" ? "hikari" : "nozomi";
}

/** Select stations without replacing the intervening railway shape by station chords. */
function selectGeometry(source: LineGeom, indices: number[]): LineGeom | null {
  const vertices = source.vertices;
  if (indices.length < 2 || !vertices || vertices.length < 2) return null;
  const first = indices[0];
  const last = indices[indices.length - 1];
  const sign = last > first ? 1 : -1;
  if (indices.some((index, i) => !Number.isInteger(index) || index < 0 || index >= source.stations.length ||
      (i > 0 && sign * (index - indices[i - 1]) <= 0))) return null;
  if (source.chainageM.length !== source.stations.length || source.radiusM.length !== source.stations.length ||
      source.gapSeconds.length !== source.stations.length - 1 ||
      source.chainageM.some((c, i) => !Number.isFinite(c) || (i > 0 && c <= source.chainageM[i - 1])) ||
      source.radiusM.some((r) => !Number.isFinite(r) || r <= 0) ||
      source.gapSeconds.some((gap) => !Number.isFinite(gap) || gap <= 0) ||
      vertices.some((v, i) => !Number.isFinite(v.lat) || !Number.isFinite(v.lng) || !Number.isFinite(v.alongM) ||
        (i > 0 && v.alongM <= vertices[i - 1].alongM))) return null;

  const start = source.chainageM[first];
  const end = source.chainageM[last];
  const low = Math.min(start, end);
  const high = Math.max(start, end);
  if (low < vertices[0].alongM || high > vertices[vertices.length - 1].alongM) return null;
  const middle = vertices.filter((v) => v.alongM > low && v.alongM < high);
  if (sign < 0) middle.reverse();
  const oriented: LineVertex[] = [
    { ...pointAtChainage(source, start), alongM: 0 },
    ...middle.map((v) => ({ ...v, alongM: sign * (v.alongM - start) })),
    { ...pointAtChainage(source, end), alongM: high - low },
  ];
  const chainageM = indices.map((index) => sign * (source.chainageM[index] - start));
  const radiusM = indices.map((index, i) => {
    const before = i > 0 ? chainageM[i] - chainageM[i - 1] : Infinity;
    const after = i < indices.length - 1 ? chainageM[i + 1] - chainageM[i] : Infinity;
    return Math.min(source.radiusM[index], 250, 0.35 * Math.min(before, after));
  });
  // These remain inherited static estimates, aggregated across skipped physical stations.
  // Ticket dates/times (including historical KODAMA 663) never drive the matcher clock.
  const gapSeconds = indices.slice(0, -1).map((index, i) => {
    const next = indices[i + 1];
    return source.gapSeconds.slice(Math.min(index, next), Math.max(index, next)).reduce((sum, gap) => sum + gap, 0);
  });
  return { stations: indices.map((index) => ({ ...source.stations[index] })), chainageM, radiusM, gapSeconds, vertices: oriented };
}

export function proposeTicketJourneys(ticket: OcrMatch, destinationOverride?: string,
  identity?: { originIds?: readonly string[]; destinationIds?: readonly string[] }): JourneyProposal {
  const originName = ticket.departureStation;
  const destinationName = destinationOverride === undefined ? ticket.arrivalStation : destinationOverride.trim() || null;
  const proposal: JourneyProposal = { originName, destinationName, options: [], reason: null, failure: null };
  if (!originName) return { ...proposal, reason: "need-origin" };
  if (!destinationName) return { ...proposal, reason: "need-destination" };
  if (originName === destinationName) return { ...proposal, reason: "same-station" };

  const serviceName = ticket.ticketKind === "fare-zone" ? null : ticket.trainName;
  const family = serviceFamily(serviceName);
  let serviceDoesNotStop = false;
  for (const origin of searchStationsExact(originName)) {
    if (identity?.originIds && !identity.originIds.includes(origin.id)) continue;
    if (!origin.pathId || origin.lineIndex === null || (family && !SHINKANSEN_LINES.has(origin.line))) continue;
    for (const destination of searchStationsExact(destinationName)) {
      if (identity?.destinationIds && !identity.destinationIds.includes(destination.id)) continue;
      if (destination.pathId !== origin.pathId || destination.company !== origin.company || destination.line !== origin.line ||
          destination.lineIndex === null || destination.lineIndex === origin.lineIndex) continue;
      const source = lineFor(origin.pathId);
      if (!source) continue;
      const pathRows = stationsOnPath(origin.pathId);
      // lineIndex is an index into the line geometry, not necessarily into the
      // shorter pathRows array (山手線 品川 is lineIndex 6 in a 17-row path).
      const rowAt = (index: number) => pathRows.find((row) => row.lineIndex === index) ?? null;
      if (rowAt(origin.lineIndex)?.id !== origin.id || rowAt(destination.lineIndex)?.id !== destination.id) continue;
      if (pathRows.some((row) => row.lineIndex === null || source.stations[row.lineIndex]?.name !== row.name ||
        row.company !== origin.company || row.line !== origin.line)) continue;
      const direction = destination.lineIndex > origin.lineIndex ? "forward" : "reverse";
      const sign = direction === "forward" ? 1 : -1;
      const indices: number[] = [];
      for (let index = origin.lineIndex; ; index += sign) {
        indices.push(index);
        if (index === destination.lineIndex) break;
      }
      const baseLine = selectGeometry(source, indices);
      if (!baseLine) continue;
      const rows = indices.map((index, localIndex) => {
        const row = rowAt(index);
        return row ? { ...row, lineIndex: localIndex } : {
          id: `${origin.pathId}:${index}`,
          name: source.stations[index].name,
          company: origin.company,
          line: origin.line,
          grade: "B" as const,
          reason: "dense" as const,
          rideable: false,
          pathId: origin.pathId,
          lineIndex: localIndex,
        };
      });
      let officialStops: string[] | null = null;
      if (family && family !== "hikari" && origin.line === "東海道新幹線") {
        const from = TOKAIDO.indexOf(origin.name);
        const to = TOKAIDO.indexOf(destination.name);
        const physical = from >= 0 && to >= 0 ? TOKAIDO.slice(Math.min(from, to), Math.max(from, to) + 1) : [];
        if (from > to) physical.reverse();
        if (physical.length === rows.length && physical.every((name, index) => name === rows[index].name)) {
          if (family === "nozomi" && (!NOZOMI.has(origin.name) || !NOZOMI.has(destination.name))) {
            serviceDoesNotStop = true;
            continue;
          }
          officialStops = family === "kodama" ? physical : physical.filter((name) => NOZOMI.has(name));
        }
      }
      proposal.options.push({
        key: `${origin.id}->${destination.id}`,
        origin: { ...origin }, destination: { ...destination }, baseLine, rows, direction, officialStops, serviceName,
      });
    }
  }
  if (!proposal.options.length) {
    outer: for (const origin of searchStationsExact(originName)) {
      if (identity?.originIds && !identity.originIds.includes(origin.id)) continue;
      if (!origin.pathId || origin.lineIndex === null) continue;
      for (const destination of searchStationsExact(destinationName)) {
        if (identity?.destinationIds && !identity.destinationIds.includes(destination.id)) continue;
        if (!destination.pathId || destination.lineIndex === null || destination.pathId === origin.pathId) continue;
        const chain = findPathChain(origin, destination);
        if (!chain) continue;
        const connected = optionFromChain(chain, origin, destination, serviceName);
        if (connected) {
          proposal.options.push(connected);
          break outer;
        }
      }
    }
  }
  if (!proposal.options.length) {
    proposal.reason = serviceDoesNotStop ? "service-does-not-stop" : "coverage-unavailable";
    const originRows = searchStationsExact(originName).filter((row) =>
      !identity?.originIds || identity.originIds.includes(row.id));
    const destinationRows = searchStationsExact(destinationName).filter((row) =>
      !identity?.destinationIds || identity.destinationIds.includes(row.id));
    proposal.failure = explainRouteFailure(originRows, destinationRows, { serviceSkip: serviceDoesNotStop });
  }
  return proposal;
}

export function buildTicketJourney(
  option: JourneyOption,
  confirmation?: { allStops?: boolean; stopNames?: string[] },
): TicketJourney | null {
  const names = option.officialStops ?? confirmation?.stopNames ??
    (confirmation?.allStops ? option.baseLine.stations.map((station) => station.name) : undefined);
  if (!names || names.length < LEAD_STOPS + 1 || new Set(names).size !== names.length ||
      names[0] !== option.origin.name || names[names.length - 1] !== option.destination.name) return null;
  const indices = names.map((name) => option.baseLine.stations.findIndex((station) => station.name === name));
  if (indices[0] !== 0 || indices[indices.length - 1] !== option.baseLine.stations.length - 1 ||
      indices.some((index, i) => index < 0 || (i > 0 && index <= indices[i - 1]))) return null;
  if (option.rows.length !== option.baseLine.stations.length || option.rows.some((row, index) => row.name !== option.baseLine.stations[index].name)) return null;
  const line = selectGeometry(option.baseLine, indices);
  if (!line) return null;

  // Evaluate ORIGINAL geometry grades over the whole corridor, even at skipped calls.
  // A reverse journey's destination may have raw index 0 or 1: that is not a GPS failure.
  let startMode: TicketJourney["startMode"] = "auto";
  const pathIds = option.pathIds ?? (option.origin.pathId ? [option.origin.pathId] : []);
  for (const row of option.rows) {
    const original = originalById.get(row.id);
    // A long N02 path can omit intermediate rows. Those synthesized rows are
    // grade B by line order, so they warn instead of blocking the whole ride.
    if (!original) {
      if (row.grade === "B") { startMode = "warn"; continue; }
      startMode = "blocked";
      break;
    }
    if (original.pathId === null || original.lineIndex === null ||
        !pathIds.includes(original.pathId) || original.company !== option.origin.company ||
        original.grade === "C" && original.reason !== "subway" && original.reason !== "tunnel" && original.reason !== "short" ||
        !(original.grade === "A" && original.reason === "auto" && original.rideable ||
          original.grade === "B" && (original.reason === "dense" || original.reason === "parallel") ||
          original.grade === "C" && (original.reason === "subway" || original.reason === "tunnel" || original.reason === "short"))) {
      startMode = "blocked";
      break;
    }
    if (original.grade === "B" || original.reason === "short") startMode = "warn";
  }
  const destinationIndex = names.length - 1;
  return {
    option, line, rows: indices.map((index, localIndex) => ({ ...option.rows[index], lineIndex: localIndex })),
    destinationIndex, triggerIndex: destinationIndex - LEAD_STOPS, startMode,
    stopProof: option.officialStops ? "official" : "user-confirmed",
  };
}
