import { buildLine, type StationPoint } from "./geo";

/**
 * Station reference points published on public station pages.
 * The polyline is the straight segments between those points.
 * It is not an N02 import and not a surveyed track centreline.
 */
export const omeStations: StationPoint[] = [
  { name: "福生", lat: 35.742361, lng: 139.327944 },
  { name: "羽村", lat: 35.758417, lng: 139.315944 },
  { name: "小作", lat: 35.776306, lng: 139.30194 },
  { name: "河辺", lat: 35.784556, lng: 139.284778 },
  { name: "東青梅", lat: 35.789889, lng: 139.272306 },
  { name: "青梅", lat: 35.790556, lng: 139.258333 },
];

export const omeLine = buildLine(omeStations);
