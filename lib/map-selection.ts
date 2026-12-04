import { CATALOG, lineFor } from "./catalog";
import { distanceM } from "./geo";

export type MapStationPoint = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  ids: string[];
  company?: string;
  line?: string;
};
export type MapSelection = { origin: MapStationPoint | null; destination: MapStationPoint };
const rows = new Map(CATALOG.map((row) => [row.id, row]));

function validatePoint(raw: unknown): MapStationPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const point = raw as Partial<MapStationPoint>;
  if (typeof point.id !== "string" || typeof point.name !== "string" ||
      typeof point.lat !== "number" || typeof point.lng !== "number" ||
      !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180 ||
      !Array.isArray(point.ids) || !point.ids.length || point.ids.length > 100) return null;
  for (const id of point.ids) {
    if (typeof id !== "string") return null;
    const row = rows.get(id);
    if (!row || row.name !== point.name || !row.pathId || row.lineIndex === null) return null;
    const station = lineFor(row.pathId)?.stations[row.lineIndex];
    if (!station || distanceM(station, { lat: point.lat, lng: point.lng }) > 301) return null;
  }
  const ids = [...new Set(point.ids)];
  if (point.company !== undefined || point.line !== undefined) {
    if (typeof point.company !== "string" || typeof point.line !== "string") return null;
    const hasLine = ids.some((id) => {
      const row = rows.get(id);
      return !!row && row.company === point.company && row.line === point.line;
    });
    if (!hasLine) return null;
    return { id: point.id, name: point.name, lat: point.lat, lng: point.lng, ids, company: point.company, line: point.line };
  }
  return { id: point.id, name: point.name, lat: point.lat, lng: point.lng, ids };
}

export function validateMapSelection(raw: unknown): MapSelection | null {
  if (!raw || typeof raw !== "object") return null;
  const selection = raw as { origin?: unknown; destination?: unknown };
  const destination = validatePoint(selection.destination);
  const origin = selection.origin == null ? null : validatePoint(selection.origin);
  if (!destination || (selection.origin != null && !origin)) return null;
  return { origin, destination };
}
