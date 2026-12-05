import {
  CATALOG,
  stationPoint,
  stationsOnPath,
  type CatalogStation,
} from "./catalog";
import { distanceM } from "./geo";
import { buildLegJourney, type TicketJourney } from "./journey";
import { transferGroup } from "./transfer-options";

const MAX_TRANSFERS = 3;
const MAX_WALK_M = 800;
const TRANSFER_PENALTY = 8;

export type AutoTransferLink = {
  /** Station where the user gets off the previous leg. */
  from: CatalogStation;
  /** Station where the user boards the next leg. */
  to: CatalogStation;
  distanceM: number;
  sameName: boolean;
};

export type AutoTransferRoute = {
  key: string;
  origin: CatalogStation;
  destination: CatalogStation;
  /** One alertable journey per leg, in travel order. */
  legs: TicketJourney[];
  transfers: AutoTransferLink[];
  transferCount: number;
  totalStops: number;
  walkingM: number;
  /** False when a leg is too short to give the usual two-stop warning. */
  alertable: boolean;
};

type EdgeKind = "ride" | "continue" | "transfer";

type GraphEdge = {
  from: string;
  to: string;
  kind: EdgeKind;
  distanceM: number;
};

type State = {
  key: string;
  rowId: string;
  dist: number;
  stops: number;
  transfers: number;
  walkingM: number;
  prevKey: string | null;
  edge: GraphEdge | null;
};

type Candidate = {
  state: State;
  finalEdge: GraphEdge | null;
  dist: number;
  stops: number;
  transfers: number;
  walkingM: number;
};

const rowById = new Map(CATALOG.map((row) => [row.id, row]));

let graphCache: Map<string, GraphEdge[]> | null = null;

function addEdge(map: Map<string, GraphEdge[]>, edge: GraphEdge) {
  const list = map.get(edge.from) ?? [];
  if (!list.some((item) => item.to === edge.to && item.kind === edge.kind)) list.push(edge);
  map.set(edge.from, list);
}

function buildGraph(): Map<string, GraphEdge[]> {
  if (graphCache) return graphCache;
  const graph = new Map<string, GraphEdge[]>();
  const rows = CATALOG.filter((row) => row.pathId && row.lineIndex !== null);

  // 1. Adjacent stations on the same N02 path.
  const byPath = new Map<string, CatalogStation[]>();
  for (const row of rows) {
    const list = byPath.get(row.pathId!) ?? [];
    list.push(row);
    byPath.set(row.pathId!, list);
  }
  for (const list of byPath.values()) {
    list.sort((a, b) => (a.lineIndex ?? 0) - (b.lineIndex ?? 0));
    for (let i = 0; i + 1 < list.length; i += 1) {
      const a = list[i];
      const b = list[i + 1];
      if ((a.lineIndex ?? 0) === (b.lineIndex ?? 0)) continue;
      addEdge(graph, { from: a.id, to: b.id, kind: "ride", distanceM: 0 });
      addEdge(graph, { from: b.id, to: a.id, kind: "ride", distanceM: 0 });
    }
  }

  // 2. Same line split into several N02 paths: continue at the shared station.
  const byLineAndName = new Map<string, CatalogStation[]>();
  for (const row of rows) {
    const key = `${row.company}\u0000${row.line}\u0000${row.name}`;
    const list = byLineAndName.get(key) ?? [];
    list.push(row);
    byLineAndName.set(key, list);
  }
  for (const list of byLineAndName.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.pathId === b.pathId) continue;
        const pa = stationPoint(a);
        const pb = stationPoint(b);
        if (!pa || !pb || distanceM(pa, pb) > MAX_WALK_M) continue;
        addEdge(graph, { from: a.id, to: b.id, kind: "continue", distanceM: distanceM(pa, pb) });
        addEdge(graph, { from: b.id, to: a.id, kind: "continue", distanceM: distanceM(pa, pb) });
      }
    }
  }

  // 3. Walk transfers at the same named / aliased interchange complex.
  const byGroup = new Map<string, CatalogStation[]>();
  for (const row of rows) {
    const key = transferGroup(row.name);
    const list = byGroup.get(key) ?? [];
    list.push(row);
    byGroup.set(key, list);
  }
  for (const list of byGroup.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.pathId === b.pathId) continue;
        // Same company and line means a continuation, not a paid transfer.
        if (a.company === b.company && a.line === b.line) continue;
        const pa = stationPoint(a);
        const pb = stationPoint(b);
        if (!pa || !pb) continue;
        const walk = distanceM(pa, pb);
        if (walk > MAX_WALK_M) continue;
        addEdge(graph, { from: a.id, to: b.id, kind: "transfer", distanceM: walk });
        addEdge(graph, { from: b.id, to: a.id, kind: "transfer", distanceM: walk });
      }
    }
  }

  graphCache = graph;
  return graph;
}

class MinHeap {
  private items: State[] = [];

  push(item: State) {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].dist <= item.dist) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }

  pop(): State | null {
    if (!this.items.length) return null;
    const first = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= this.items.length) break;
        const child = right < this.items.length && this.items[right].dist < this.items[left].dist ? right : left;
        if (this.items[child].dist >= last.dist) break;
        this.items[index] = this.items[child];
        index = child;
      }
      this.items[index] = last;
    }
    return first;
  }
}

function edgeCost(edge: GraphEdge): number {
  if (edge.kind === "ride") return 1;
  if (edge.kind === "continue") return 0;
  return TRANSFER_PENALTY + edge.distanceM / 100;
}

function edgeStops(edge: GraphEdge): number {
  return edge.kind === "ride" ? 1 : 0;
}

function buildRoute(
  candidate: Candidate,
  origin: CatalogStation,
  destination: CatalogStation,
  states: Map<string, State>,
): AutoTransferRoute | null {
  const chain: GraphEdge[] = [];
  let state: State | null = candidate.state;
  while (state?.edge) {
    chain.push(state.edge);
    state = state.prevKey ? states.get(state.prevKey) ?? null : null;
  }
  chain.reverse();
  if (candidate.finalEdge) chain.push(candidate.finalEdge);

  let legStart = origin;
  let legEnd = origin;
  let legPaths: string[] = origin.pathId ? [origin.pathId] : [];
  const legSpecs: { origin: CatalogStation; destination: CatalogStation; paths: string[] }[] = [];
  const transfers: AutoTransferLink[] = [];

  for (const edge of chain) {
    const to = rowById.get(edge.to);
    if (!to) return null;
    if (edge.kind === "transfer") {
      if (!legStart.pathId || !legEnd.pathId || !legPaths.length) return null;
      // A transfer at the boarding station has no ride before it. Keep the
      // walk link but do not create an impossible zero-stop alert leg.
      if (legStart.id !== legEnd.id) {
        legSpecs.push({ origin: legStart, destination: legEnd, paths: [...legPaths] });
      }
      transfers.push({
        from: legEnd,
        to,
        distanceM: edge.distanceM,
        sameName: legEnd.name === to.name,
      });
      legStart = to;
      legEnd = to;
      legPaths = to.pathId ? [to.pathId] : [];
    } else {
      if (edge.kind === "continue" && to.pathId && legPaths[legPaths.length - 1] !== to.pathId) {
        legPaths.push(to.pathId);
      }
      legEnd = to;
    }
  }
  if (!legStart.pathId || !legEnd.pathId || !legPaths.length) return null;
  if (legStart.id !== legEnd.id) {
    legSpecs.push({ origin: legStart, destination: legEnd, paths: [...legPaths] });
  }

  const legs: TicketJourney[] = [];
  for (const spec of legSpecs) {
    const journey = buildLegJourney(spec.origin, spec.destination, spec.paths);
    if (!journey) return null;
    legs.push(journey);
  }
  if (!legs.length) return null;
  return {
    key: `${origin.id}->${destination.id}:${legs.map((leg) => leg.option.key).join("|")}`,
    origin,
    destination,
    legs,
    transfers,
    transferCount: transfers.length,
    totalStops: candidate.stops,
    walkingM: Math.round(candidate.walkingM),
    alertable: legs.every((leg) => leg.destinationIndex >= 2),
  };
}

/**
 * Find automatic routes with at most two line changes. The graph is built from
 * the N02 station rows: adjacent stops are one edge, same-line path breaks are
 * free continuations, and named/aliased stations within 800 m are transfers.
 */
export function planAutoTransfer(
  origin: CatalogStation | null,
  destination: CatalogStation | null,
): AutoTransferRoute[] {
  if (!origin?.pathId || origin.lineIndex === null || !destination?.pathId || destination.lineIndex === null) return [];
  if (origin.id === destination.id) {
    const leg = buildLegJourney(origin, destination, [origin.pathId]);
    return leg ? [{
      key: `${origin.id}->${destination.id}:direct`,
      origin, destination, legs: [leg], transfers: [], transferCount: 0,
      totalStops: 0, walkingM: 0, alertable: false,
    }] : [];
  }

  const graph = buildGraph();
  const states = new Map<string, State>();
  const heap = new MinHeap();
  const start: State = {
    key: `${origin.id}|0`,
    rowId: origin.id,
    dist: 0,
    stops: 0,
    transfers: 0,
    walkingM: 0,
    prevKey: null,
    edge: null,
  };
  states.set(start.key, start);
  heap.push(start);
  const best = new Map<string, number>([[start.key, 0]]);
  const candidates: Candidate[] = [];

  while (true) {
    const current = heap.pop();
    if (!current) break;
    const currentBest = best.get(current.key);
    if (currentBest === undefined || current.dist > currentBest) continue;

    if (current.rowId === destination.id) {
      candidates.push({
        state: current,
        finalEdge: null,
        dist: current.dist,
        stops: current.stops,
        transfers: current.transfers,
        walkingM: current.walkingM,
      });
    }

    for (const edge of graph.get(current.rowId) ?? []) {
      const nextRow = rowById.get(edge.to);
      if (!nextRow) continue;
      const nextTransfers = current.transfers + (edge.kind === "transfer" ? 1 : 0);
      if (nextTransfers > MAX_TRANSFERS) continue;
      const nextDist = current.dist + edgeCost(edge);
      const nextStops = current.stops + edgeStops(edge);
      const nextWalking = current.walkingM + (edge.kind === "transfer" ? edge.distanceM : 0);

      if (nextRow.id === destination.id) {
        candidates.push({
          state: current,
          finalEdge: edge,
          dist: nextDist,
          stops: nextStops,
          transfers: nextTransfers,
          walkingM: nextWalking,
        });
      }

      const key = `${nextRow.id}|${nextTransfers}`;
      const known = best.get(key);
      if (known !== undefined && known <= nextDist) continue;
      best.set(key, nextDist);
      const next: State = {
        key,
        rowId: nextRow.id,
        dist: nextDist,
        stops: nextStops,
        transfers: nextTransfers,
        walkingM: nextWalking,
        prevKey: current.key,
        edge,
      };
      states.set(key, next);
      heap.push(next);
    }
  }

  const routes: AutoTransferRoute[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const route = buildRoute(candidate, origin, destination, states);
    if (!route) continue;
    if (seen.has(route.key)) continue;
    seen.add(route.key);
    routes.push(route);
  }
  routes.sort((a, b) =>
    a.transferCount - b.transferCount ||
    a.totalStops - b.totalStops ||
    a.walkingM - b.walkingM);
  return routes.slice(0, 8);
}

/**
 * Count line changes that actually lead to another train. A final walk from
 * the last platform to the destination entrance is not another transfer.
 */
export function autoRouteTransferCount(route: AutoTransferRoute): number {
  return route.transfers.filter((link) =>
    route.legs.some((leg) =>
      leg.option.origin.id === link.to.id
      || (link.sameName && leg.option.origin.name === link.to.name))).length;
}
