/**
 * Pure map data helpers: place selection is independent of GPS/ride eligibility.
 * No DOM, network access, dependencies, or input mutation.
 *
 * @typedef {{lat: number, lng: number}} Coordinate
 * @typedef {{name: string, lat: number, lng: number}} LineStation
 * @typedef {{id: string, company?: string, line?: string, source?: string, stations: LineStation[], vertices?: number[][]}} RailwayLine
 * @typedef {{id: string, name: string, pathId: string|null, lineIndex: number|null, company?: string, line?: string, grade?: string, reason?: string, rideable?: boolean}} CatalogRow
 * @typedef {{id: string, name: string, lat: number, lng: number, ids: string[]}} MapPoint
 * @typedef {{id: string, latlngs: number[][]}} MapTrack
 * @typedef {{id: string, company?: string, line?: string, pointIds: string[]}} MapRoute
 */

const EARTH_RADIUS_M = 6371000;
const GROUP_RADIUS_M = 300;

/** @param {Coordinate|null|undefined} point @returns {boolean} */
function validCoordinate(point) {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

/**
 * Great-circle distance in metres; invalid coordinates return Infinity.
 * @param {Coordinate} a
 * @param {Coordinate} b
 * @returns {number}
 */
export function distanceMeters(a, b) {
  if (!validCoordinate(a) || !validCoordinate(b)) return Infinity;
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

/**
 * Join coordinates to catalog identities strictly by pathId + lineIndex, never
 * by an id suffix or station name. Canonical names come from matched catalog
 * rows, so every returned id resolves to that point's name in the catalog.
 * Same-name stations merge only when every member is within 300 m of every
 * other member (no transitive chaining). The first member supplies id/position;
 * ids retains all unique identities, including non-rideable/blocked rows.
 * Tracks use only original vertices in their original order, converted from
 * [lng, lat, alongM] to [lat, lng]. No station-to-station fallback is generated.
 * Imported routes whose geometry is only their station coordinates are used for
 * routing but omitted from map tracks, so they cannot draw false straight lines.
 *
 * @param {RailwayLine[]} lines
 * @param {CatalogRow[]} catalog
 * @returns {{points: MapPoint[], tracks: MapTrack[], routes: MapRoute[], routesByPoint: Map<string, MapRoute[]>}}
 */
export function buildMapData(lines, catalog) {
  /** @type {Map<string, Map<number, CatalogRow[]>>} */
  const identities = new Map();
  for (const row of catalog) {
    if (!row || typeof row.id !== "string" || !row.id.trim()
      || typeof row.name !== "string" || !row.name.trim()
      || typeof row.pathId !== "string" || !row.pathId.trim()
      || !Number.isInteger(row.lineIndex) || row.lineIndex < 0) continue;
    let indexes = identities.get(row.pathId);
    if (!indexes) identities.set(row.pathId, indexes = new Map());
    const rows = indexes.get(row.lineIndex);
    if (rows) rows.push(row);
    else indexes.set(row.lineIndex, [row]);
  }

  /** @type {MapPoint[]} */
  const points = [];
  /** @type {MapTrack[]} */
  const tracks = [];
  /** @type {MapRoute[]} */
  const routes = [];
  /** @type {Map<string, MapRoute[]>} */
  const routesByPoint = new Map();
  /** @type {Map<string, {point: MapPoint, members: Coordinate[]}[]>} */
  const groupsByName = new Map();
  for (const line of lines) {
    if (!line || typeof line.id !== "string" || !line.id.trim()) continue;
    const latlngs = [];
    for (const vertex of Array.isArray(line.vertices) ? line.vertices : []) {
      if (Array.isArray(vertex) && validCoordinate({ lat: vertex[1], lng: vertex[0] })) {
        latlngs.push([vertex[1], vertex[0]]);
      }
    }
    if (latlngs.length >= 2 && line.source !== "鉄道駅LOD") tracks.push({ id: line.id, latlngs });

    const indexes = identities.get(line.id);
    if (!indexes || !Array.isArray(line.stations)) continue;
    /** @type {string[]} */
    const routePointIds = [];
    const routePointIdSet = new Set();
    line.stations.forEach((station, lineIndex) => {
      if (!validCoordinate(station)) return;
      for (const row of indexes.get(lineIndex) || []) {
        let groups = groupsByName.get(row.name);
        if (!groups) groupsByName.set(row.name, groups = []);
        const group = groups.find(({ members }) =>
          members.every((member) => distanceMeters(member, station) <= GROUP_RADIUS_M));
        if (group) {
          if (!group.point.ids.includes(row.id)) group.point.ids.push(row.id);
          group.members.push({ lat: station.lat, lng: station.lng });
          if (!routePointIdSet.has(group.point.id)) {
            routePointIdSet.add(group.point.id);
            routePointIds.push(group.point.id);
          }
        } else {
          const point = { id: row.id, name: row.name, lat: station.lat, lng: station.lng, ids: [row.id] };
          points.push(point);
          groups.push({ point, members: [{ lat: station.lat, lng: station.lng }] });
          routePointIdSet.add(point.id);
          routePointIds.push(point.id);
        }
      }
    });
    if (routePointIds.length > 0) {
      const route = { id: line.id, company: line.company, line: line.line, pointIds: routePointIds };
      routes.push(route);
      for (const pointId of routePointIds) {
        const atPoint = routesByPoint.get(pointId);
        if (atPoint) atPoint.push(route);
        else routesByPoint.set(pointId, [route]);
      }
    }
  }
  return { points, tracks, routes, routesByPoint };
}

/**
 * Return a route's station points in the original line order, skipping ids
 * that are not present in the supplied point list.
 * @param {MapPoint[]} points
 * @param {MapRoute} route
 * @returns {MapPoint[]}
 */
export function routeStations(points, route) {
  const byId = new Map(points.map((point) => [point.id, point]));
  return (route?.pointIds || []).map((id) => byId.get(id)).filter(Boolean);
}

/** A distinct destination on the selected origin route can be applied with one tap. */
export function isAlongLineDestination(origin, destination, route) {
  return !!origin && !!destination && origin.id !== destination.id
    && Array.isArray(route?.pointIds)
    && route.pointIds.includes(origin.id) && route.pointIds.includes(destination.id);
}

/**
 * Search station names only (case-sensitive substring). Exact names rank first,
 * then prefixes, then substrings; same-name points rank nearest to a valid
 * center. Blank queries return [], and the result never mutates points.
 * @param {MapPoint[]} points
 * @param {string} query
 * @param {Coordinate} [center]
 * @param {number} [limit=30]
 * @returns {MapPoint[]}
 */
export function searchMapPoints(points, query, center, limit = 30) {
  const q = typeof query === "string" ? query.trim() : "";
  if (!q || !Number.isFinite(limit) || limit <= 0) return [];
  const rank = (name) => name === q ? 0 : name.startsWith(q) ? 1 : 2;
  const useCenter = validCoordinate(center);
  return points.filter((point) => point.name.includes(q))
    .sort((a, b) => rank(a.name) - rank(b.name)
      || a.name.localeCompare(b.name, "ja")
      || (useCenter ? distanceMeters(a, center) - distanceMeters(b, center) : 0)
      || a.id.localeCompare(b.id))
    .slice(0, Math.floor(limit));
}

/**
 * Find an exact canonical station name, nearest to a valid center. Without a
 * valid center the first exact point in input order wins. Never selects a
 * substring match; null means there is no exact match.
 * @param {MapPoint[]} points
 * @param {string} name
 * @param {Coordinate} [center]
 * @returns {MapPoint|null}
 */
export function findMapPoint(points, name, center) {
  const exactName = typeof name === "string" ? name.trim() : "";
  if (!exactName) return null;
  let found = null;
  for (const point of points) {
    if (point.name !== exactName) continue;
    if (!found || (validCoordinate(center)
      && distanceMeters(point, center) < distanceMeters(found, center))) found = point;
  }
  return found;
}
