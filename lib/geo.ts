export type LatLng = { lat: number; lng: number };

const M_PER_DEG_LAT = 111_320;

export function distanceM(a: LatLng, b: LatLng): number {
  const lat0 = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const x = (b.lng - a.lng) * M_PER_DEG_LAT * Math.cos(lat0);
  const y = (b.lat - a.lat) * M_PER_DEG_LAT;
  return Math.hypot(x, y);
}

export type StationPoint = { name: string; lat: number; lng: number };

export type LineVertex = { lat: number; lng: number; alongM: number };

export type LineGeom = {
  stations: StationPoint[];
  chainageM: number[];
  radiusM: number[];
  /** Seconds from station i to i+1. Unmeasured lines use 180. */
  gapSeconds: number[];
  /** Track shape. When omitted, the station-to-station chords are the shape. */
  vertices?: LineVertex[];
};

export function buildLine(stations: StationPoint[], gapSeconds?: number[]): LineGeom {
  const chainageM = [0];
  for (let i = 1; i < stations.length; i++) {
    chainageM.push(chainageM[i - 1] + distanceM(stations[i - 1], stations[i]));
  }
  const radiusM = stations.map((_, i) => {
    const gaps: number[] = [];
    if (i > 0) gaps.push(chainageM[i] - chainageM[i - 1]);
    if (i < stations.length - 1) gaps.push(chainageM[i + 1] - chainageM[i]);
    return Math.min(250, 0.35 * Math.min(...gaps));
  });
  return {
    stations,
    chainageM,
    radiusM,
    gapSeconds: gapSeconds ?? stations.slice(0, -1).map(() => 180),
  };
}

export type Projection = { alongM: number; crossM: number };

function shapeOf(line: LineGeom): LineVertex[] {
  if (line.vertices && line.vertices.length >= 2) return line.vertices;
  return line.stations.map((station, index) => ({
    lat: station.lat,
    lng: station.lng,
    alongM: line.chainageM[index],
  }));
}

export function projectOntoLine(point: LatLng, line: LineGeom): Projection {
  let best: Projection | null = null;
  const verts = shapeOf(line);
  const cos = Math.cos((point.lat * Math.PI) / 180);
  const px = point.lng * M_PER_DEG_LAT * cos;
  const py = point.lat * M_PER_DEG_LAT;
  for (let i = 0; i < verts.length - 1; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    const ax = a.lng * M_PER_DEG_LAT * cos;
    const ay = a.lat * M_PER_DEG_LAT;
    const bx = b.lng * M_PER_DEG_LAT * cos;
    const by = b.lat * M_PER_DEG_LAT;
    const abx = bx - ax;
    const aby = by - ay;
    const ab2 = abx * abx + aby * aby;
    const t = ab2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby) / ab2));
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const crossM = Math.hypot(px - cx, py - cy);
    const alongM = a.alongM + t * (b.alongM - a.alongM);
    if (!best || crossM < best.crossM) best = { alongM, crossM };
  }
  return best ?? { alongM: 0, crossM: Number.POSITIVE_INFINITY };
}

export function pointAtChainage(line: LineGeom, alongM: number): LatLng {
  const verts = shapeOf(line);
  const total = verts[verts.length - 1]?.alongM ?? 0;
  const target = Math.min(Math.max(alongM, 0), total);
  for (let i = 0; i < verts.length - 1; i++) {
    const start = verts[i].alongM;
    const end = verts[i + 1].alongM;
    if (target > end && i < verts.length - 2) continue;
    const span = end - start;
    const t = span === 0 ? 0 : (target - start) / span;
    const a = verts[i];
    const b = verts[i + 1];
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  }
  const last = verts[verts.length - 1];
  return { lat: last.lat, lng: last.lng };
}
