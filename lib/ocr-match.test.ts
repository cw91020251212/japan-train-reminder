import { describe, expect, it } from "vitest";
import { searchStations, startMode } from "./catalog";
import { applyOcrText } from "./ocr-match";

describe("photo station text", () => {
  it("sends a correct reading through the name list and does not select a row", () => {
    const applied = applyOcrText("青梅駅");
    expect(applied.selected).toBeNull();
    expect(applied.query).toBe("青梅");
    expect(applyOcrText("青 梅\n").query).toBe("青梅");
    expect(applyOcrText("青 梅\n").selected).toBeNull();
    const rows = searchStations(applied.query).filter((row) => row.name === "青梅" && row.line === "青梅線");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ company: "東日本旅客鉄道", rideable: true });
    expect(startMode(rows[0])).toBe("auto");
  });

  it("does not skip confirmation when the reading is exact or wrong", () => {
    expect(applyOcrText("新宿").selected).toBeNull();
    expect(searchStations(applyOcrText("新宿").query).length).toBeGreaterThan(1);
    const wrong = applyOcrText("これは駅名ではない xyz");
    expect(wrong.selected).toBeNull();
    expect(searchStations(wrong.query)).toEqual([]);
    const misread = applyOcrText("目 黛");
    expect(misread.selected).toBeNull();
    expect(misread.query).not.toBe("目黒");
    expect(searchStations(misread.query).some((row) => row.name === "目黒")).toBe(false);
    expect(applyOcrText("Ome Station")).toEqual({ query: "", selected: null });
    expect(applyOcrText("   ")).toEqual({ query: "", selected: null });
  });
});
