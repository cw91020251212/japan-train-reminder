/**
 * Build a compact catalog from MLIT N02 GeoJSON.
 * Source zip is not stored in the app. Output is processed.
 *
 * Usage: node scripts/build-n02.mjs /tmp/n02/stations.geojson /tmp/n02/sections.geojson
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const stationPath = process.argv[2];
const sectionPath = process.argv[3];
if (!stationPath || !sectionPath) {
  console.error("usage: node scripts/build-n02.mjs stations.geojson sections.geojson");
  process.exit(1);
}

const M_PER_DEG_LAT = 111_320;
const SNAP = 0.00025;

function distanceM(a, b) {
  const lat0 = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const x = (b.lng - a.lng) * M_PER_DEG_LAT * Math.cos(lat0);
  const y = (b.lat - a.lat) * M_PER_DEG_LAT;
  return Math.hypot(x, y);
}

function nodeKey(lng, lat) {
  return `${Math.round(lng / SNAP)}:${Math.round(lat / SNAP)}`;
}

function midpoint(coords) {
  let lat = 0;
  let lng = 0;
  for (const [x, y] of coords) {
    lng += x;
    lat += y;
  }
  return { lng: lng / coords.length, lat: lat / coords.length };
}

function isSubway(company, line) {
  if (company === "東京都") return line !== "荒川線" && line !== "日暮里・舎人ライナー";
  if (company === "大阪市高速電気軌道") return !line.includes("南港ポートタウン");
  return (
    company === "東京地下鉄" ||
    company === "名古屋市" ||
    company === "京都市" ||
    company === "横浜市" ||
    company === "神戸市" ||
    company === "福岡市" ||
    company === "札幌市" ||
    company === "仙台市"
  );
}

function chainSections(sections) {
  const edges = sections.map((coords, id) => ({
    id,
    coords,
    a: nodeKey(coords[0][0], coords[0][1]),
    b: nodeKey(coords[coords.length - 1][0], coords[coords.length - 1][1]),
  }));
  const adj = new Map();
  function push(node, edgeId, atStart) {
    if (!adj.has(node)) adj.set(node, []);
    adj.get(node).push({ edgeId, atStart });
  }
  for (const edge of edges) {
    push(edge.a, edge.id, true);
    push(edge.b, edge.id, false);
  }
  const degree = new Map();
  for (const [node, list] of adj) degree.set(node, list.length);
  const used = new Set();

  function walk(start) {
    const out = [];
    let node = start;
    let guard = 0;
    while (guard++ < edges.length + 2) {
      const next = (adj.get(node) || []).find((item) => !used.has(item.edgeId));
      if (!next) break;
      used.add(next.edgeId);
      const edge = edges[next.edgeId];
      const seq = next.atStart ? edge.coords : [...edge.coords].reverse();
      if (out.length === 0) out.push(...seq);
      else out.push(...seq.slice(1));
      node = next.atStart ? edge.b : edge.a;
      if ((degree.get(node) || 0) !== 2) break;
    }
    return out;
  }

  const paths = [];
  for (const [node, deg] of degree) {
    if (deg !== 1) continue;
    if ((adj.get(node) || []).some((item) => !used.has(item.edgeId))) paths.push(walk(node));
  }
  for (const edge of edges) {
    if (!used.has(edge.id)) paths.push(walk(edge.a));
  }
  return paths.filter((coords) => coords.length >= 2);
}

function simplify(coords, tolM) {
  if (coords.length < 3) return coords;
  const keep = new Array(coords.length).fill(false);
  keep[0] = true;
  keep[coords.length - 1] = true;
  function recur(lo, hi) {
    let best = -1;
    let bestD = 0;
    const a = { lng: coords[lo][0], lat: coords[lo][1] };
    const b = { lng: coords[hi][0], lat: coords[hi][1] };
    for (let i = lo + 1; i < hi; i++) {
      const p = { lng: coords[i][0], lat: coords[i][1] };
      const ab = distanceM(a, b) || 1;
      const area = Math.abs((b.lng - a.lng) * (a.lat - p.lat) - (a.lng - p.lng) * (b.lat - a.lat));
      const lat0 = a.lat * (Math.PI / 180);
      const d = (area * M_PER_DEG_LAT * M_PER_DEG_LAT * Math.cos(lat0)) / ab;
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (bestD > tolM && best >= 0) {
      keep[best] = true;
      recur(lo, best);
      recur(best, hi);
    }
  }
  recur(0, coords.length - 1);
  return coords.filter((_, i) => keep[i]);
}

function projectPoint(point, verts) {
  let best = null;
  let second = null;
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
    const crossM = Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
    const alongM = a.alongM + t * (b.alongM - a.alongM);
    const hit = { alongM, crossM };
    if (!best || crossM < best.crossM) {
      second = best;
      best = hit;
    } else if (!second || crossM < second.crossM) second = hit;
  }
  const ambiguous = Boolean(
    best &&
      second &&
      second.crossM < 80 &&
      Math.abs(second.crossM - best.crossM) < 40 &&
      Math.abs(second.alongM - best.alongM) > 400,
  );
  return { ...best, ambiguous };
}

function verticesFromCoords(coords) {
  const verts = [{ lng: coords[0][0], lat: coords[0][1], alongM: 0 }];
  for (let i = 1; i < coords.length; i++) {
    const prev = verts[verts.length - 1];
    const cur = { lng: coords[i][0], lat: coords[i][1] };
    verts.push({ ...cur, alongM: prev.alongM + distanceM(prev, cur) });
  }
  return verts;
}

function gradeOf({ stationCount, minGapM, buffersOverlap, subway, tunnel, parallel, ordered, loop }) {
  if (stationCount < 3) return { grade: "C", reason: "short" };
  if (subway) return { grade: "C", reason: "subway" };
  if (tunnel) return { grade: "C", reason: "tunnel" };
  if (loop || !ordered) return { grade: "C", reason: loop ? "loop" : "order" };
  if (minGapM < 1000 || buffersOverlap) return { grade: "B", reason: "dense" };
  if (parallel) return { grade: "B", reason: "parallel" };
  return { grade: "A", reason: "auto" };
}

function radii(chainage) {
  return chainage.map((c, i) => {
    const gaps = [];
    if (i > 0) gaps.push(c - chainage[i - 1]);
    if (i < chainage.length - 1) gaps.push(chainage[i + 1] - c);
    return Math.min(250, 0.35 * Math.min(...gaps));
  });
}

console.log("reading");
const stationsFc = JSON.parse(readFileSync(stationPath, "utf8"));
const sectionsFc = JSON.parse(readFileSync(sectionPath, "utf8"));

const stationByLine = new Map();
for (const feature of stationsFc.features) {
  const p = feature.properties;
  const key = `${p.N02_004}\t${p.N02_003}`;
  if (!stationByLine.has(key)) stationByLine.set(key, new Map());
  const byCode = stationByLine.get(key);
  const point = midpoint(feature.geometry.coordinates);
  const prev = byCode.get(p.N02_005c);
  if (!prev) byCode.set(p.N02_005c, { code: p.N02_005c, name: p.N02_005, ...point });
}

const sectionByLine = new Map();
for (const feature of sectionsFc.features) {
  const p = feature.properties;
  const key = `${p.N02_004}\t${p.N02_003}`;
  if (!sectionByLine.has(key)) sectionByLine.set(key, []);
  sectionByLine.get(key).push(feature.geometry.coordinates);
}

const draft = [];
let pathSerial = 0;
for (const [key, sections] of sectionByLine) {
  const [company, line] = key.split("\t");
  const subway = isSubway(company, line);
  const stationMap = stationByLine.get(key) || new Map();
  const rawPaths = chainSections(sections);
  rawPaths.forEach((coords, part) => {
    const simplified = simplify(coords, 40);
    const verts = verticesFromCoords(simplified);
    const loop =
      nodeKey(simplified[0][0], simplified[0][1]) ===
      nodeKey(simplified[simplified.length - 1][0], simplified[simplified.length - 1][1]);
    const placed = [];
    let ambiguous = false;
    for (const station of stationMap.values()) {
      const hit = projectPoint(station, verts);
      if (!hit || hit.crossM > 180) continue;
      if (hit.ambiguous) ambiguous = true;
      placed.push({ ...station, alongM: hit.alongM });
    }
    placed.sort((a, b) => a.alongM - b.alongM);
    const unique = [];
    for (const station of placed) {
      const prev = unique[unique.length - 1];
      if (prev && prev.name === station.name && Math.abs(prev.alongM - station.alongM) < 80) continue;
      unique.push(station);
    }
    draft.push({
      id: `p${pathSerial++}`,
      company,
      line,
      part,
      subway,
      loop,
      ordered: !ambiguous,
      tunnel: false,
      verts,
      stations: unique,
    });
  });
}

function clipVerts(verts, fromM, toM) {
  const out = [];
  for (let i = 0; i < verts.length - 1; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    if (b.alongM < fromM || a.alongM > toM) continue;
    const span = b.alongM - a.alongM || 1;
    const t0 = Math.max(0, (fromM - a.alongM) / span);
    const t1 = Math.min(1, (toM - a.alongM) / span);
    const at = (t) => ({
      lng: a.lng + (b.lng - a.lng) * t,
      lat: a.lat + (b.lat - a.lat) * t,
      alongM: a.alongM + span * t,
    });
    if (out.length === 0) out.push(at(t0));
    out.push(at(t1));
  }
  return out.length >= 2 ? out : verts;
}

function reverseGeom(path) {
  const start = path.verts[0].alongM;
  const end = path.verts[path.verts.length - 1].alongM;
  const span = end - start;
  return {
    ...path,
    verts: [...path.verts].reverse().map((v) => ({ ...v, alongM: span - (v.alongM - start) })),
    stations: [...path.stations].reverse().map((s) => ({ ...s, alongM: span - (s.alongM - start) })),
  };
}

function splitSpecial(paths) {
  const out = [];
  for (const path of paths) {
    if (path.line !== "青梅線" || path.company !== "東日本旅客鉄道") {
      out.push(path);
      continue;
    }
    const iF = path.stations.findIndex((s) => s.name === "福生");
    const iO = path.stations.findIndex((s) => s.name === "青梅");
    if (iF < 0 || iO < 0) {
      out.push(path);
      continue;
    }
    const lo = Math.min(iF, iO);
    const hi = Math.max(iF, iO);
    const towardOme = iO < iF ? path.stations.slice(0, lo) : path.stations.slice(hi + 1);
    const middle = path.stations.slice(lo, hi + 1);
    const towardTachikawa = iO < iF ? path.stations.slice(hi + 1) : path.stations.slice(0, lo);
    const slices = [
      { stations: towardOme, tunnel: true },
      { stations: middle, tunnel: false },
      { stations: towardTachikawa, tunnel: false },
    ];
    for (const slice of slices) {
      if (slice.stations.length === 0) continue;
      const fromM = slice.stations[0].alongM;
      const toM = slice.stations[slice.stations.length - 1].alongM;
      let next = {
        ...path,
        stations: slice.stations,
        tunnel: slice.tunnel,
        loop: false,
        verts: clipVerts(path.verts, fromM, toM),
      };
      const names = next.stations.map((s) => s.name);
      if (names[0] === "青梅" && names[names.length - 1] === "福生") next = reverseGeom(next);
      next.id = `p${pathSerial++}`;
      out.push(next);
    }
  }
  return out;
}

const split = splitSpecial(draft);

function samplesOf(path) {
  const start = path.verts[0].alongM;
  const total = path.verts[path.verts.length - 1].alongM;
  const pts = [];
  for (let along = start; along <= total + 0.1; along += 300) {
    let seg = path.verts[0];
    for (let i = 0; i < path.verts.length - 1; i++) {
      if (path.verts[i + 1].alongM >= along || i === path.verts.length - 2) {
        const a = path.verts[i];
        const b = path.verts[i + 1];
        const span = b.alongM - a.alongM || 1;
        const t = Math.min(1, Math.max(0, (along - a.alongM) / span));
        seg = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
        break;
      }
    }
    pts.push(seg);
  }
  return pts;
}

console.log("parallel check", split.length, "paths");
const grid = new Map();
const samples = split.map((path) => samplesOf(path));
split.forEach((path, index) => {
  for (const pt of samples[index]) {
    const cell = `${Math.floor(pt.lat / 0.003)}:${Math.floor(pt.lng / 0.003)}`;
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell).push({ index, ...pt });
  }
});

const parallelRun = new Array(split.length).fill(0);
for (let index = 0; index < split.length; index++) {
  let run = 0;
  let maxRun = 0;
  for (const pt of samples[index]) {
    const cx = Math.floor(pt.lat / 0.003);
    const cy = Math.floor(pt.lng / 0.003);
    let near = false;
    for (let dx = -1; dx <= 1 && !near; dx++) {
      for (let dy = -1; dy <= 1 && !near; dy++) {
        const bucket = grid.get(`${cx + dx}:${cy + dy}`);
        if (!bucket) continue;
        for (const other of bucket) {
          if (other.index === index) continue;
          const otherPath = split[other.index];
          const thisPath = split[index];
          if (otherPath.company === thisPath.company && otherPath.line === thisPath.line) continue;
          if (distanceM(pt, other) < 150) {
            near = true;
            break;
          }
        }
      }
    }
    run = near ? run + 300 : 0;
    if (run > maxRun) maxRun = run;
  }
  parallelRun[index] = maxRun;
}

const catalog = [];
const autoPaths = [];
const counts = { A: 0, B: 0, C: 0, stations: 0, reasons: {} };
const seenSeq = new Set();

for (let index = 0; index < split.length; index++) {
  const path = split[index];
  if (path.stations.length === 0) continue;
  const seq = `${path.company}\t${path.line}\t${path.stations.map((s) => s.name).join(">")}`;
  if (seenSeq.has(seq)) continue;
  seenSeq.add(seq);
  const chainage = path.stations.map((s) => s.alongM);
  const gaps = [];
  for (let i = 1; i < chainage.length; i++) gaps.push(chainage[i] - chainage[i - 1]);
  const minGapM = gaps.length ? Math.min(...gaps) : 0;
  const rad = chainage.length ? radii(chainage) : [];
  let buffersOverlap = false;
  for (let i = 1; i < rad.length; i++) {
    if (rad[i - 1] + rad[i] >= chainage[i] - chainage[i - 1]) buffersOverlap = true;
  }
  const graded = gradeOf({
    stationCount: path.stations.length,
    minGapM,
    buffersOverlap,
    subway: path.subway,
    tunnel: path.tunnel,
    parallel: parallelRun[index] >= 800,
    ordered: path.ordered,
    loop: path.loop,
  });
  counts[graded.grade] += 1;
  counts.reasons[graded.reason] = (counts.reasons[graded.reason] || 0) + 1;
  const rideable = graded.grade === "A";
  const stored = graded.grade === "A" || graded.grade === "B";
  if (stored) {
    autoPaths.push({
      id: path.id,
      company: path.company,
      line: path.line,
      stations: path.stations.map((s) => ({
        name: s.name,
        lat: Number(s.lat.toFixed(6)),
        lng: Number(s.lng.toFixed(6)),
      })),
      vertices: path.verts.map((v) => [
        Number(v.lng.toFixed(5)),
        Number(v.lat.toFixed(5)),
        Math.round(v.alongM),
      ]),
    });
  }
  path.stations.forEach((station, lineIndex) => {
    counts.stations += 1;
    catalog.push({
      id: `${path.id}:${station.code}`,
      name: station.name,
      company: path.company,
      line: path.line,
      grade: graded.grade,
      reason: graded.reason,
      rideable,
      pathId: stored ? path.id : null,
      lineIndex: stored ? lineIndex : null,
      pathStations: path.stations.length,
    });
  });
}

const rank = { auto: 0, dense: 2, parallel: 2, subway: 3, tunnel: 3, order: 4, loop: 4, short: 9 };
const bestRow = new Map();
for (const row of catalog) {
  const key = `${row.name}\t${row.company}\t${row.line}`;
  const prev = bestRow.get(key);
  const better =
    !prev ||
    row.pathStations > prev.pathStations ||
    (row.pathStations === prev.pathStations && rank[row.reason] < rank[prev.reason]);
  if (better) bestRow.set(key, row);
}
const deduped = [...bestRow.values()];
deduped.sort((a, b) => a.name.localeCompare(b.name, "ja") || a.company.localeCompare(b.company, "ja"));
for (const row of deduped) delete row.pathStations;
catalog.length = 0;
catalog.push(...deduped);
counts.stations = catalog.length;

const summary = {
  source: "国土交通省 国土数値情報（鉄道データ）N02 2025年度",
  basisDate: "2025-12-31",
  retrieved: "2026-11-24",
  license: "CC BY 4.0",
  url: "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html",
  processed:
    "車站座標是月台線段的中點。路線段已接成折線並簡化。這不是國土交通省原封未改的檔案。N02 沒有隧道欄位；只有青梅線青梅站以西，依公開路線圖標成隧道段。",
  classAMeans: "站距、緩衝區與平行線檢查通過。不是全國無隧道的保證。",
  stationFeatures: stationsFc.features.length,
  sectionFeatures: sectionsFc.features.length,
  counts,
};

const outDir = resolve(here, "../data");
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, "n02-catalog.json"), JSON.stringify(catalog));
writeFileSync(resolve(outDir, "n02-paths.json"), JSON.stringify(autoPaths));
writeFileSync(resolve(outDir, "n02-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
console.log("catalog bytes", JSON.stringify(catalog).length, "paths", JSON.stringify(autoPaths).length);
