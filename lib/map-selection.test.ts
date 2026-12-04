import { describe, expect, it } from "vitest";
import { CATALOG, lineFor } from "./catalog";
import { validateMapSelection, type MapStationPoint } from "./map-selection";
import { applyOcrText } from "./ocr-match";
import { proposeTicketJourneys } from "./journey";
import rawLines from "../data/n02-paths.json";
import rawCatalog from "../data/n02-catalog.json";
// @ts-expect-error Browser ESM uses JSDoc; allowJs is deliberately not enabled project-wide.
import { buildMapData } from "../public/route-map/map-data.js";

function point(id: string): MapStationPoint {
  const row = CATALOG.find((item) => item.id === id)!;
  const coordinate = lineFor(row.pathId!)!.stations[row.lineIndex!];
  return { id, name: row.name, lat: coordinate.lat, lng: coordinate.lng, ids: [id] };
}
const shizuoka = point("p1188:006129");
const shinagawa = point("p1188:004092");
describe("map selection identities", () => {
  it("validates every real map point and includes Kakegawa's shinkansen platform in its nearby place", () => {
    const data = buildMapData(rawLines, rawCatalog) as { points: MapStationPoint[] };
    expect(data.points.length).toBeGreaterThan(8000);
    for (const destination of data.points) expect(validateMapSelection({ destination }), destination.id).not.toBeNull();
    const kakegawa = data.points.find((item) => item.name === "掛川")!;
    expect(kakegawa.ids).toContain("p1188:006748");
    expect(kakegawa.ids).toContain("p1210:006746");
  });
  it("accepts a mapped non-rideable station without bypassing journey confirmation", () => {
    expect(CATALOG.find((row) => row.id === shizuoka.id)!.rideable).toBe(false);
    expect(validateMapSelection({ origin: shinagawa, destination: shizuoka })).toEqual({ origin: shinagawa, destination: shizuoka });
    const proposal = proposeTicketJourneys(applyOcrText("乗車駅: 品川"), "静岡", { originIds: shinagawa.ids, destinationIds: shizuoka.ids });
    expect(proposal.options).toHaveLength(1);
    expect(proposal.options[0].officialStops).toBeNull();
  });
  it("rejects unknown IDs, mismatched station names and remote coordinates", () => {
    expect(validateMapSelection({ destination: { ...shizuoka, ids: ["missing"] } })).toBeNull();
    expect(validateMapSelection({ destination: { ...shizuoka, name: "東京" } })).toBeNull();
    expect(validateMapSelection({ destination: { ...shizuoka, lat: 43 } })).toBeNull();
    expect(validateMapSelection({ destination: { ...shizuoka, lng: NaN } })).toBeNull();
    expect(validateMapSelection({ origin: { ...shinagawa, ids: [] }, destination: shizuoka })).toBeNull();
  });
  it("allows destination-only selection and removes duplicate IDs", () => {
    expect(validateMapSelection({ destination: { ...shizuoka, ids: [...shizuoka.ids, ...shizuoka.ids] } })).toEqual({ origin: null, destination: shizuoka });
  });
  it("keeps the route chosen in the map and rejects a route the station does not serve", () => {
    const withLine = { ...shizuoka, company: "東海旅客鉄道", line: "東海道新幹線" };
    expect(validateMapSelection({ destination: withLine })).toEqual({ origin: null, destination: withLine });
    expect(validateMapSelection({ destination: { ...withLine, line: "東海道線" } })).toBeNull();
  });
  it("never substitutes other same-name catalog rows when IDs are restricted", () => {
    const ticket = applyOcrText("乗車駅: 品川\n到着駅: 静岡\n列車名: KODAMA 663");
    expect(proposeTicketJourneys(ticket, "静岡", { destinationIds: shizuoka.ids }).options).toHaveLength(1);
    expect(proposeTicketJourneys(ticket, "静岡", { destinationIds: [] }).options).toHaveLength(0);
    expect(proposeTicketJourneys(ticket, "静岡", { originIds: [] }).options).toHaveLength(0);
    expect(proposeTicketJourneys(ticket, "静岡", { destinationIds: shinagawa.ids }).reason).toBe("coverage-unavailable");
  });
});
