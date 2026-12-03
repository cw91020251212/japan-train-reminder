import { describe, expect, it } from "vitest";
// @ts-expect-error Browser ESM uses JSDoc; this project does not enable allowJs.
import { REGIONS, inverseProject, project, pointInRegion, unwarp, warp } from "../public/route-map/schematic-map.js";

const majorPlaces = [
  ["HOK", 43.0686, 141.3508],
  ["TOH", 38.2682, 140.8694],
  ["KNT", 35.6812, 139.7671],
  ["CHT", 35.1815, 136.9066],
  ["JSH", 36.5613, 136.6562],
  ["KNK", 34.6937, 135.5023],
  ["CUG", 34.3853, 132.4553],
  ["SHK", 34.3401, 134.0434],
  ["KYU", 33.5904, 130.4207],
] as const;

describe("schematic map regions", () => {
  it("uses unique region ids and valid bounds", () => {
    expect(new Set(REGIONS.map((region: { id: string }) => region.id)).size).toBe(REGIONS.length);
    for (const region of REGIONS) {
      expect(region.minLat).toBeLessThan(region.maxLat);
      expect(region.minLng).toBeLessThan(region.maxLng);
      expect(region.minLat).toBeGreaterThan(20);
      expect(region.maxLat).toBeLessThan(50);
    }
  });

  it("contains each major city in its selected region", () => {
    for (const [id, lat, lng] of majorPlaces) {
      const matches = REGIONS.filter((region: { minLat: number; maxLat: number; minLng: number; maxLng: number }) =>
        pointInRegion({ lat, lng }, region));
      expect(matches.map((region: { id: string }) => region.id)).toContain(id);
    }
  });
});

describe("schematic map projection", () => {
  it("round-trips Tokyo through the radial warp", () => {
    const original = project(35.681236, 139.767125);
    const restored = unwarp(...warp(original[0], original[1]));
    expect(restored[0]).toBeCloseTo(original[0], 6);
    expect(restored[1]).toBeCloseTo(original[1], 6);
  });

  it("round-trips outer Kanto points without drifting", () => {
    for (const [lat, lng] of [[35.0, 139.0], [36.5, 140.5], [34.8, 138.5]]) {
      const original = project(lat, lng);
      const restored = unwarp(...warp(original[0], original[1]));
      const [restoredLat, restoredLng] = inverseProject(restored[0], restored[1]);
      expect(restoredLat).toBeCloseTo(lat, 4);
      expect(restoredLng).toBeCloseTo(lng, 4);
    }
  });
});
