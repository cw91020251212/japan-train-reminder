"use client";

import { pointAtChainage, type LineGeom, type LineVertex } from "../lib/geo";
import { flowRoles } from "../lib/flow";
import { plotLine } from "../lib/mapframe";

const WIDTH = 360;
const HEIGHT = 220;

export default function LineMap({
  line,
  here,
  nextIndex,
  destinationIndex,
  chainage,
}: {
  line: LineGeom;
  here: number | null;
  nextIndex: number | null;
  destinationIndex: number | null;
  chainage: number | null;
}) {
  const shape: LineVertex[] =
    line.vertices && line.vertices.length >= 2
      ? line.vertices
      : line.stations.map((station, index) => ({
          lat: station.lat,
          lng: station.lng,
          alongM: line.chainageM[index] ?? 0,
        }));
  const track = shape.map((vertex) => ({ lat: vertex.lat, lng: vertex.lng }));
  const herePoint =
    chainage !== null ? pointAtChainage(line, chainage) : here !== null ? line.stations[here] : null;
  const nextPoint = nextIndex !== null ? line.stations[nextIndex] : null;
  const destPoint = destinationIndex !== null ? line.stations[destinationIndex] : null;
  const plot = plotLine({
    track,
    visited: chainage === null ? [] : visitedUntil(shape, chainage),
    stations: line.stations,
    here: herePoint,
    next: nextPoint,
    destination: destPoint,
    width: WIDTH,
    height: HEIGHT,
  });
  const roles = flowRoles({
    count: line.stations.length,
    here,
    next: nextIndex,
    destination: destinationIndex,
  });
  const hereName = here !== null ? line.stations[here]?.name ?? "途中" : chainage !== null ? "途中" : "";
  const nextName = nextPoint?.name ?? "";
  const destName = destPoint?.name ?? "";

  return (
    <figure className="line-map" data-map="on">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="路線地圖">
        <rect width={WIDTH} height={HEIGHT} className="line-map-paper" />
        <text x="16" y="28" className="line-map-north">
          北
        </text>
        <polyline className="line-map-under" points={pointsOf(plot.track)} />
        <polyline className="line-map-track" points={pointsOf(plot.track)} />
        {plot.visited.length >= 2 && <polyline className="line-map-visited" points={pointsOf(plot.visited)} />}
        {plot.stations.map((point, index) =>
          roles[index].destination || roles[index].next || roles[index].here ? null : (
            <circle
              key={line.stations[index].name + index}
              cx={point.x}
              cy={point.y}
              r={roles[index].passed ? 5 : 4.5}
              className={roles[index].passed ? "line-map-passed" : "line-map-stop"}
            />
          ),
        )}
        {plot.destination && destName && (
          <circle data-map-dest={destName} cx={plot.destination.x} cy={plot.destination.y} r={8} className="line-map-dest" />
        )}
        {plot.next && nextName && (
          <circle data-map-next={nextName} cx={plot.next.x} cy={plot.next.y} r={8} className="line-map-next" />
        )}
        {plot.here && hereName && (
          <circle data-map-here={hereName} cx={plot.here.x} cy={plot.here.y} r={9} className="line-map-here" />
        )}
      </svg>
      <figcaption>
        <span>北朝上</span>
        {hereName && <span data-map-here-label={hereName}>現在 {hereName}</span>}
        {nextName && <span>下一站 {nextName}</span>}
        {destName && <span>目的地 {destName}</span>}
      </figcaption>
    </figure>
  );
}

function pointsOf(points: { x: number; y: number }[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(" ");
}

function visitedUntil(shape: LineVertex[], chainage: number): { lat: number; lng: number }[] {
  const out: { lat: number; lng: number }[] = [];
  for (let index = 0; index < shape.length - 1; index++) {
    const start = shape[index];
    const end = shape[index + 1];
    if (chainage <= start.alongM) break;
    out.push({ lat: start.lat, lng: start.lng });
    if (chainage <= end.alongM) {
      const span = end.alongM - start.alongM;
      const t = span <= 0 ? 0 : (chainage - start.alongM) / span;
      out.push({ lat: start.lat + (end.lat - start.lat) * t, lng: start.lng + (end.lng - start.lng) * t });
      break;
    }
  }
  return out;
}
