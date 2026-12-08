import { describe, expect, it } from "vitest";
// @ts-expect-error Browser ESM uses JSDoc; this project does not enable allowJs.
import { buildMapData, distanceMeters, findMapPoint, isAlongLineDestination, routeStations, searchMapPoints } from "../public/route-map/map-data.js";

function station(name: string, lat: unknown = 35, lng: unknown = 139) {
  return { name, lat, lng };
}
function line(id: string, stations: ReturnType<typeof station>[], vertices: unknown[] = []) {
  return { id, company: "会社", line: "路線", stations, vertices };
}
function row(id: string, pathId: string | null, lineIndex: number | null, name: string,
  extra: { grade?: string; reason?: string; rideable?: boolean } = {}) {
  return { id, pathId, lineIndex, name, company: "会社", line: "路線", grade: "A", reason: "ok", rideable: true, ...extra };
}
function point(id: string, name: string, lat = 35, lng = 139) {
  return { id, name, lat, lng, ids: [id] };
}

describe("buildMapData", () => {
  it("joins by pathId and lineIndex, not catalog order or the id suffix", () => {
    const lines = [line("path-a", [station("raw zero", 35, 139), station("raw one", 36, 140)]),
      line("path-b", [station("raw zero", 37, 141)])];
    const catalog = [row("unrelated:000000", "path-a", 1, "一番"),
      row("path-a:999999", "path-a", 0, "零番"), row("other-id", "path-b", 0, "別駅")];
    expect(buildMapData(lines, catalog).points).toEqual([
      point("path-a:999999", "零番", 35, 139),
      point("unrelated:000000", "一番", 36, 140),
      point("other-id", "別駅", 37, 141),
    ]);
  });

  it("uses the matched catalog name, even if the source geometry name differs", () => {
    const catalog = [row("verified", "p", 0, "正式駅名")];
    const { points } = buildMapData([line("p", [station("geometry label")])], catalog);
    expect(points[0].name).toBe("正式駅名");
    for (const id of points[0].ids) {
      expect(catalog.find((entry) => entry.id === id)?.name).toBe(points[0].name);
    }
  });

  it("groups nearby same-name stations across companies/paths and retains every id", () => {
    const lines = [line("a", [station("中央", 35, 139)]), line("b", [station("中央", 35.0005, 139)])];
    const catalog = [row("a:12345", "a", 0, "中央"),
      { ...row("b:54321", "b", 0, "中央"), company: "別会社", line: "別路線" }];
    const { points } = buildMapData(lines, catalog);
    expect(distanceMeters(lines[0].stations[0], lines[1].stations[0])).toBeLessThan(120);
    expect(points).toEqual([{ ...point("a:12345", "中央"), ids: ["a:12345", "b:54321"] }]);
  });

  it("keeps distant same-name stations separate", () => {
    const { points } = buildMapData([
      line("a", [station("中央", 35, 139)]), line("b", [station("中央", 36, 139)]),
    ], [row("a-id", "a", 0, "中央"), row("b-id", "b", 0, "中央")]);
    expect(points).toHaveLength(2);
    expect(points.map((entry: ReturnType<typeof point>) => entry.ids)).toEqual([["a-id"], ["b-id"]]);
  });

  it("does not merge distant endpoints via a chain of nearby same-name stations", () => {
    const positions = [0, 0.002, 0.004];
    const lines = positions.map((lat, index) => line(`p${index}`, [station("中央", lat, 0)]));
    const catalog = positions.map((_, index) => row(`id${index}`, `p${index}`, 0, "中央"));
    const { points } = buildMapData(lines, catalog);
    expect(distanceMeters(lines[0].stations[0], lines[2].stations[0])).toBeGreaterThan(300);
    expect(points.map((entry: ReturnType<typeof point>) => entry.ids)).toEqual([["id0", "id1"], ["id2"]]);
  });

  it("uses a 300 metre grouping threshold", () => {
    const latitudeAt = (metres: number) => metres / 6371000 * 180 / Math.PI;
    const lines = [line("a", [station("境界", 0, 0)]),
      line("b", [station("境界", latitudeAt(299.99), 0)]),
      line("c", [station("境界", latitudeAt(300.01), 0)])];
    const catalog = [row("a", "a", 0, "境界"), row("b", "b", 0, "境界"), row("c", "c", 0, "境界")];
    expect(buildMapData(lines, catalog).points.map((entry: ReturnType<typeof point>) => entry.ids))
      .toEqual([["a", "b"], ["c"]]);
  });

  it("never merges different catalog names at the same coordinate", () => {
    const { points } = buildMapData([line("p", [station("source")])], [
      row("one", "p", 0, "一番"), row("two", "p", 0, "二番"),
    ]);
    expect(points.map((entry: ReturnType<typeof point>) => [entry.name, entry.ids]))
      .toEqual([["一番", ["one"]], ["二番", ["two"]]]);
  });

  it("deduplicates repeated catalog identities within a group", () => {
    const entry = row("same-id", "p", 0, "中央");
    expect(buildMapData([line("p", [station("中央")])], [entry, entry]).points[0].ids)
      .toEqual(["same-id"]);
  });

  it("skips malformed/out-of-range coordinates without shifting station indexes", () => {
    const stations = [station("null", null, 139), station("string", "35", 139),
      station("nan", NaN, 139), station("infinity", 35, Infinity),
      station("latitude", 90.1, 139), station("longitude", 35, -180.1),
      station("undefined", undefined, 139), null, station("valid", 0, 0)];
    const catalog = stations.map((_, index) => row(`id${index}`, "p", index, `駅${index}`));
    // Explicit undefined above is replaced by the fixture default; make it malformed.
    stations[6] = { name: "undefined", lat: undefined, lng: 139 };
    const { points } = buildMapData([line("p", stations as ReturnType<typeof station>[])], catalog);
    expect(points).toEqual([point("id8", "駅8", 0, 0)]);
  });

  it("does not invent identities for unmatched points or invalid catalog joins", () => {
    const lines = [line("p", [station("known"), station("unmatched", 36, 139)])];
    const catalog = [row("known-id", "p", 0, "known"), row("no-path", null, 1, "unmatched"),
      row("wrong-path", "other", 1, "unmatched"), row("no-index", "p", null, "unmatched"),
      row("fractional", "p", 0.5, "unmatched"), row("negative", "p", -1, "unmatched"),
      row("out-of-bounds", "p", 2, "unmatched"), row("", "p", 1, "unmatched"),
      row("no-name", "p", 1, "")];
    expect(buildMapData(lines, catalog).points).toEqual([point("known-id", "known")]);
    expect(buildMapData(lines, []).points).toEqual([]);
  });

  it("keeps non-rideable grade B/C locations selectable when identity and coordinates exist", () => {
    const catalog = [row("blocked-c", "p", 0, "禁止駅", { grade: "C", reason: "subway", rideable: false }),
      row("blocked-b", "p", 1, "注意駅", { grade: "B", reason: "dense", rideable: false })];
    const { points } = buildMapData([line("p", [station("禁止駅"), station("注意駅", 36, 139)])], catalog);
    expect(points).toHaveLength(2);
    expect(findMapPoint(points, "禁止駅")?.ids).toEqual(["blocked-c"]);
    expect(searchMapPoints(points, "注意駅")[0].ids).toEqual(["blocked-b"]);
    expect(catalog.every((entry) => !entry.rideable)).toBe(true);
  });

  it("uses original railway vertices, not straight segments between stations", () => {
    const vertices = [[139, 35, 0], [139.4, 35.8, 100], [140, 36, 200]];
    const { tracks } = buildMapData([line("curved", [station("a"), station("b", 36, 140)], vertices)], []);
    expect(tracks).toEqual([{ id: "curved", latlngs: [[35, 139], [35.8, 139.4], [36, 140]] }]);
    expect(tracks[0].latlngs).toHaveLength(3);
    expect(vertices).toEqual([[139, 35, 0], [139.4, 35.8, 100], [140, 36, 200]]);
  });

  it("omits unusable tracks and never falls back to station coordinates", () => {
    const lines = [line("no-vertices", [station("a"), station("b", 36, 140)]),
      line("invalid", [], [[139, NaN, 0], [null, 35, 1], [181, 35, 2], [139, 91, 3]]),
      line("single", [], [[139, 35, 0]]),
      line("filtered", [], [[139, 35, 0], null, ["140", 36, 100], [140, 36, 200]])];
    const { tracks } = buildMapData(lines, []);
    expect(tracks).toEqual([{ id: "filtered", latlngs: [[35, 139], [36, 140]] }]);
  });

  it("omits synthetic station-to-station tracks from imported transfer routes", () => {
    const imported = {
      ...line("imported", [station("a"), station("b", 36, 140)], [[139, 35, 0], [140, 36, 100]]),
      source: "鉄道駅LOD",
    };
    const actual = line("actual", [station("a"), station("b", 36, 140)], [[139, 35, 0], [139.5, 35.5, 100], [140, 36, 200]]);
    const catalog = [row("i0", "imported", 0, "a"), row("i1", "imported", 1, "b"),
      row("a0", "actual", 0, "a"), row("a1", "actual", 1, "b")];
    const { tracks, routes } = buildMapData([imported, actual], catalog);
    expect(tracks).toEqual([{ id: "actual", latlngs: [[35, 139], [35.5, 139.5], [36, 140]] }]);
    expect(routes.map((route: { id: string }) => route.id)).toEqual(["imported", "actual"]);
  });

  it("does not mutate input data and returns independent track arrays", () => {
    const lines = [line("p", [station("中央")], [[139, 35, 0], [140, 36, 100]])];
    const catalog = [row("id", "p", 0, "中央")];
    const snapshot = structuredClone({ lines, catalog });
    const { points, tracks } = buildMapData(lines, catalog);
    searchMapPoints(points, "中央");
    findMapPoint(points, "中央");
    tracks[0].latlngs[0][0] = 0;
    points[0].ids.push("output-only");
    expect({ lines, catalog }).toEqual(snapshot);
  });
});

describe("line routes and along-line stations", () => {
  const a = station("起点", 35, 139);
  const b = station("中央", 35.001, 139);
  const d = station("支线终点", 35.003, 139);
  const lines = [line("main", [a, b, a]), line("branch", [b, d])];
  const catalog = [
    row("main:0", "main", 0, "起点"), row("main:1", "main", 1, "中央"),
    row("main:2", "main", 2, "起点"), row("branch:0", "branch", 0, "中央"),
    row("branch:1", "branch", 1, "支线终点"),
  ];

  it("keeps each line's station order, drops repeated stops, and shares merged points", () => {
    const data = buildMapData(lines, catalog);
    expect(data.routes.map((route: { id: string; pointIds: string[] }) => [route.id, route.pointIds]))
      .toEqual([["main", ["main:0", "main:1"]], ["branch", ["main:1", "branch:1"]]]);
    expect(data.points.find((entry: ReturnType<typeof point>) => entry.id === "main:1")?.ids)
      .toEqual(["main:1", "branch:0"]);
  });

  it("indexes every route at a shared point and resolves stations in line order", () => {
    const data = buildMapData(lines, catalog);
    expect(data.routesByPoint.get("main:1")?.map((route: { id: string }) => route.id))
      .toEqual(["main", "branch"]);
    const branch = data.routes.find((route: { id: string }) => route.id === "branch");
    expect(routeStations(data.points, branch).map((entry: ReturnType<typeof point>) => entry.name))
      .toEqual(["中央", "支线终点"]);
  });

  it("allows one-tap destination selection only for a different station on the active route", () => {
    const route = { id: "main", pointIds: ["main:0", "main:1"] };
    expect(isAlongLineDestination(point("main:0", "起点"), point("main:1", "中央"), route)).toBe(true);
    expect(isAlongLineDestination(point("main:0", "起点"), point("main:0", "起点"), route)).toBe(false);
    expect(isAlongLineDestination(point("main:0", "起点"), point("branch:1", "支线终点"), route)).toBe(false);
    expect(isAlongLineDestination(point("branch:1", "支线终点"), point("main:1", "中央"), route)).toBe(false);
  });

  it("skips missing point ids and tolerates a missing route", () => {
    const data = buildMapData(lines, catalog);
    expect(routeStations(data.points, { id: "sparse", pointIds: ["main:0", "missing", "main:1"] })
      .map((entry: ReturnType<typeof point>) => entry.id)).toEqual(["main:0", "main:1"]);
    expect(routeStations(data.points, null as never)).toEqual([]);
  });

  it("does not create routes for lines without any joined station", () => {
    const data = buildMapData([line("empty", [station("未接上")])], []);
    expect(data.routes).toEqual([]);
    expect(data.routesByPoint.size).toBe(0);
  });
});

describe("station name search", () => {
  const points = [point("prefix", "東京南", 35, 139), point("far", "東京", 40, 139),
    point("substring", "新東京", 35, 139), point("near", "東京", 35, 139)];
  const center = { lat: 35, lng: 139 };

  it("ranks exact names first, then prefixes/substrings; same names rank nearest", () => {
    expect(searchMapPoints(points, " 東京 ", center).map((entry: ReturnType<typeof point>) => entry.id))
      .toEqual(["near", "far", "prefix", "substring"]);
    expect(searchMapPoints(points, "東京", { lat: 40, lng: 139 }, 2)
      .map((entry: ReturnType<typeof point>) => entry.id)).toEqual(["far", "near"]);
    expect(points.map((entry) => entry.id)).toEqual(["prefix", "far", "substring", "near"]);
  });

  it("searches names only, never company, line, or catalog id", () => {
    const fixture = [{ ...point("secret-id", "中央"), company: "東京会社", line: "東京路線" }];
    expect(searchMapPoints(fixture, "東京")).toEqual([]);
    expect(searchMapPoints(fixture, "secret-id")).toEqual([]);
    expect(searchMapPoints(fixture, "中央")).toEqual(fixture);
  });

  it("handles blank queries and limits, defaulting to 30 results", () => {
    const many = Array.from({ length: 35 }, (_, index) => point(`id${index}`, `中央${index}`));
    expect(searchMapPoints(many, "中央")).toHaveLength(30);
    expect(searchMapPoints(many, "中央", undefined, 3)).toHaveLength(3);
    expect(searchMapPoints(many, "中央", undefined, 0)).toEqual([]);
    expect(searchMapPoints(many, "中央", undefined, -1)).toEqual([]);
    expect(searchMapPoints(many, "中央", undefined, NaN)).toEqual([]);
    expect(searchMapPoints(points, "  ")).toEqual([]);
  });

  it("finds nearest exact names only, or null; without center uses the first exact point", () => {
    expect(findMapPoint(points, " 東京 ", center)).toBe(points[3]);
    expect(findMapPoint(points, "東京", { lat: 40, lng: 139 })).toBe(points[1]);
    expect(findMapPoint(points, "東京")).toBe(points[1]);
    expect(findMapPoint(points, "東京", { lat: NaN, lng: 139 })).toBe(points[1]);
    expect(findMapPoint(points, "京", center)).toBeNull();
    expect(findMapPoint(points, "", center)).toBeNull();
    expect(findMapPoint([], "東京", center)).toBeNull();
  });
});

describe("distanceMeters", () => {
  it("computes symmetric great-circle distance and handles the antimeridian", () => {
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 0 })).toBe(0);
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111194.9266, 3);
    const a = { lat: 35, lng: 139 };
    const b = { lat: 36, lng: 140 };
    expect(distanceMeters(a, b)).toBeCloseTo(distanceMeters(b, a), 6);
    expect(distanceMeters({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 })).toBeLessThan(23000);
    expect(Number.isFinite(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }))).toBe(true);
  });

  it("returns Infinity for invalid coordinates rather than an erroneous finite distance", () => {
    for (const invalid of [{ lat: NaN, lng: 0 }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 },
      { lat: "35", lng: 139 }, { lat: null, lng: 139 }]) {
      expect(distanceMeters(invalid, { lat: 0, lng: 0 })).toBe(Infinity);
    }
  });
});
