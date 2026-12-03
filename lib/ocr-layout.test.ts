import { describe, expect, it } from "vitest";
import fixtures from "./ocr-layout.fixtures.json";
import { interpretTicketDocument, type TicketDocument, type TicketWord } from "./ocr-layout";

const word = (text: string, x: number, y: number, width = 100, height = 25): TicketWord => ({ text, confidence: 0.99, box: { x, y, width, height } });

describe("ticket coordinates from actual local OCR", () => {
  it("reads Shinagawa to Shizuoka from aligned 発/着 fields, not arbitrary station order", () => {
    const result = interpretTicketDocument(fixtures[0]);
    expect(result).toMatchObject({ departureStation: "品川", arrivalStation: "静岡", query: "静岡", departureTime: "14:34", arrivalTime: "15:51", trainName: "KODAMA 663", travelDate: "8月9日（年不明）", selected: null });
    expect(result.rawText).toBe(fixtures[0].text);
  });
  it("leaves conflicting raw and geometric times unresolved", () => {
    const document = structuredClone(fixtures[0]);
    document.text += "\n発車時刻: 16:00";
    document.lines.push([word("発車時刻: 16:00", 0, 800)]);
    expect(interpretTicketDocument(document).departureTime).toBeNull();
  });
  it("does not resurrect a fare origin rejected for conflicting raw labels", () => {
    const document = structuredClone(fixtures[1]);
    document.text += "\n乗車駅: 東京\n乗車駅: 京都";
    document.lines.push([word("乗車駅: 東京", 0, 800)], [word("乗車駅: 京都", 0, 850)]);
    expect(interpretTicketDocument(document)).toMatchObject({ ticketKind: "fare-zone", departureStation: null, departureStationText: null, arrivalStation: null, query: "" });
  });
  it.each([
    [1, "代々木", "150"], [2, "国立", "380"], [3, "京都", "740"], [4, "熱海", "140"],
  ])("keeps fare-layout origin %s without inventing a destination", (index, origin, amount) => {
    const result = interpretTicketDocument(fixtures[Number(index)]);
    expect(result).toMatchObject({ departureStation: origin, ticketKind: "fare-zone", arrivalStation: null, arrivalStationText: null, selected: null, query: "" });
    expect(result.fareZoneText).toBe(`${amount}円（區間字樣未讀清）`);
  });
  it("does not infer direction from two station names without time roles", () => {
    const result = interpretTicketDocument({ text: "品川 静岡", lines: [[word("品川", 0, 0), word("静岡", 200, 0)]] });
    expect(result.query).toBe("");
    expect(result.arrivalStation).toBeNull();
  });
  it("does not join distant or contradictory station/time boxes", () => {
    const lines = [[word("品川", 0, 0), word("静岡", 200, 0)], [word("14:34発", 0, 500), word("15:51着", 200, 500)]];
    expect(interpretTicketDocument({ text: "品川 静岡\n14:34発 15:51着", lines }).query).toBe("");
    lines[1] = [word("14:34発", 0, 40), word("15:51着", 200, 40)];
    lines[0].push(word("東京", 0, 5));
    expect(interpretTicketDocument({ text: "品川 静岡 東京", lines }).query).toBe("");
  });
  it("does not correct OCR spelling or use an unknown romanization", () => {
    const document: TicketDocument = { text: "SHINAGAWA SHIZU0KA\n14:34発 15:51着", lines: [[word("SHINAGAWA", 0, 0), word("SHIZU0KA", 200, 0)], [word("14:34発", 0, 40), word("15:51着", 200, 40)]] };
    expect(interpretTicketDocument(document).query).toBe("");
  });
  it("requires railway heading and child-fare alignment, not a bare amount", () => {
    const result = interpretTicketDocument({ text: "ATAMI\n140", lines: [[word("ATAMI", 0, 0)], [word("140", 200, 50, 100, 60)]] });
    expect(result.ticketKind).toBe("unknown");
    expect(result.query).toBe("");
  });
});

describe("ticket lines with two station names", () => {
  it("reads left-to-right endpoints when a railway company and fare prove ticket layout", () => {
    const document: TicketDocument = {
      text: "近畿日本鉄道\n乗車券\n590円\n鳥羽 松阪\nTOBA MATSUSAKA",
      lines: [
        [word("近畿日本鉄道", 0, 0)],
        [word("乗車券", 0, 25)],
        [word("590円", 200, 25)],
        [word("鳥羽", 0, 55), word("松阪", 200, 55)],
        [word("TOBA", 0, 85), word("MATSUSAKA", 200, 85)],
      ],
    };
    expect(interpretTicketDocument(document)).toMatchObject({
      departureStation: "鳥羽", arrivalStation: "松阪", query: "松阪", ticketKind: "destination",
    });
  });
});
