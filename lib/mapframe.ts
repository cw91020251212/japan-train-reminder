import type { LatLng } from "./geo";

const M_PER_DEG_LAT = 111_320;

export type MapXY = { x: number; y: number };

export type MapPlot = {
  width: number;
  height: number;
  track: MapXY[];
  visited: MapXY[];
  stations: MapXY[];
  here: MapXY | null;
  next: MapXY | null;
  destination: MapXY | null;
};

/** Fit the line into a north-up map. East is to the right. */
export function plotLine(input: {
  track: LatLng[];
  visited?: LatLng[];
  stations: LatLng[];
  here: LatLng | null;
  next: LatLng | null;
  destination: LatLng | null;
  width: number;
  height: number;
}): MapPlot {
  const extras = [input.here, input.next, input.destination].filter((point): point is LatLng => point !== null);
  const all = [...input.track, ...input.stations, ...extras];
  const project = projector(all, input.width, input.height);
  return {
    width: input.width,
    height: input.height,
    track: input.track.map(project),
    visited: (input.visited ?? []).map(project),
    stations: input.stations.map(project),
    here: input.here ? project(input.here) : null,
    next: input.next ? project(input.next) : null,
    destination: input.destination ? project(input.destination) : null,
  };
}

function projector(points: LatLng[], width: number, height: number): (point: LatLng) => MapXY {
  const pad = 36;
  if (points.length === 0) return () => ({ x: width / 2, y: height / 2 });
  const lat0 = points.reduce((sum, point) => sum + point.lat, 0) / points.length;
  const cos = Math.cos((lat0 * Math.PI) / 180);
  const meters = points.map((point) => ({
    x: point.lng * M_PER_DEG_LAT * cos,
    y: point.lat * M_PER_DEG_LAT,
  }));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of meters) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const innerW = Math.max(width - pad * 2, 1);
  const innerH = Math.max(height - pad * 2, 1);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const ox = pad + (innerW - spanX * scale) / 2;
  const oy = pad + (innerH - spanY * scale) / 2;
  return (point) => {
    const x = point.lng * M_PER_DEG_LAT * cos;
    const y = point.lat * M_PER_DEG_LAT;
    return {
      x: ox + (x - minX) * scale,
      y: oy + (maxY - y) * scale,
    };
  };
}
