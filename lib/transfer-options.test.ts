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

  it("finds a subway interchange now that the missing path is filled", () => {
    const options = sharedTransferOptions(row("梅田", "1号線(御堂筋線)"), row("大阪梅田", "宝塚線"));
    expect(options.some((option) => option.station.name === "梅田")).toBe(true);
    const 梅田 = options.find((option) => option.station.name === "梅田")!;
    expect(梅田.distanceM).toBeGreaterThan(0);
    expect(梅田.distanceM).toBeLessThanOrEqual(800);
  });

  it("matches the different official names of the Namba interchange", () => {
    const options = sharedTransferOptions(row("難波", "1号線(御堂筋線)"), row("大阪難波", "難波線"));
    expect(options.map((option) => option.station.name)).toContain("難波");
    expect(options.find((option) => option.station.name === "難波")!.distanceM).toBeLessThanOrEqual(800);
  });

  it("matches Osaka station with the Umeda subway complex", () => {
    const options = sharedTransferOptions(row("大阪", "大阪環状線"), row("梅田", "1号線(御堂筋線)"));
    const osaka = options.find((option) => option.station.name === "大阪")!;
    expect(osaka).toBeDefined();
    expect(osaka.distanceM).toBeGreaterThan(0);
    expect(osaka.distanceM).toBeLessThanOrEqual(800);
  });

  it("finds the Kyoto subway interchange", () => {
    const options = sharedTransferOptions(row("京都", "烏丸線"), row("三条京阪", "東西線"));
    expect(options.map((option) => option.station.name)).toContain("烏丸御池");
  });

  it("finds the full Yamanote line interchange with Marunouchi", () => {
    const options = sharedTransferOptions(row("新宿", "山手線"), row("東京", "4号線丸ノ内線"));
    expect(options.map((option) => option.station.name)).toEqual(expect.arrayContaining(["新宿", "池袋"]));
  });
});
