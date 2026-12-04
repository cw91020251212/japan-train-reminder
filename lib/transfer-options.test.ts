import { describe, expect, it } from "vitest";
import { searchStations } from "./catalog";
import { sharedTransferOptions } from "./transfer-options";

function row(name: string, line: string) {
  const found = searchStations(name).find((station) => station.name === name && station.line === line);
  if (!found) throw new Error(`${name} ${line}`);
  return found;
}

describe("shared transfer stations", () => {
  it("lists stations where the Yamanote segment meets the Tokyu Meguro line", () => {
    const options = sharedTransferOptions(row("五反田", "山手線"), row("不動前", "目黒線"));
    expect(options.length).toBeGreaterThan(0);
    expect(options.some((option) => option.station.name === "目黒")).toBe(true);
    expect(options.every((option) => option.next.name === "不動前")).toBe(true);
  });

  it("returns nothing for a direct destination on the same line", () => {
    expect(sharedTransferOptions(row("五反田", "山手線"), row("大崎", "山手線"))).toEqual([]);
  });

  it("returns nothing when the lines do not meet", () => {
    expect(sharedTransferOptions(row("五反田", "山手線"), row("青梅", "青梅線"))).toEqual([]);
  });
});
