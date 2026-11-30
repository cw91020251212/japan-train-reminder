import { describe, expect, it } from "vitest";
import { plotLine } from "./mapframe";

describe("line map", () => {
  it("keeps north up and east to the right", () => {
    const plot = plotLine({
      track: [
        { lat: 35, lng: 139 },
        { lat: 35.4, lng: 139.2 },
        { lat: 36, lng: 140 },
      ],
      stations: [
        { lat: 35, lng: 139 },
        { lat: 36, lng: 140 },
      ],
      here: { lat: 35.2, lng: 139.2 },
      next: { lat: 35.5, lng: 139.6 },
      destination: { lat: 36, lng: 140 },
      width: 360,
      height: 220,
    });
    const [start, end] = plot.stations;
    expect(end.y).toBeLessThan(start.y);
    expect(end.x).toBeGreaterThan(start.x);
    expect(plot.here!.y).toBeGreaterThan(end.y);
    expect(plot.destination!.x).toBeGreaterThan(plot.next!.x);
    expect(plot.track[1].x).toBeGreaterThan(plot.track[0].x);
    expect(plot.track[1].y).toBeLessThan(plot.track[0].y);
    for (const point of [...plot.track, ...plot.stations, plot.here!, plot.next!, plot.destination!]) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(360);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(220);
    }
  });
});
