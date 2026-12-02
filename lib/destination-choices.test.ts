import { describe, expect, it } from "vitest";
import { getDestinationChoices } from "./destination-choices";

const origin = "代々木";

describe("getDestinationChoices", () => {
  it("returns unique stations sharing an origin path and excludes the origin", () => {
    const choices = getDestinationChoices(origin, "", false, "");
    expect(choices.common.length).toBeGreaterThan(0);
    expect(choices.common).not.toContain(origin);
    expect(new Set(choices.common).size).toBe(choices.common.length);
    expect(choices.other).toEqual([]);
  });

  it("filters station names without duplicating catalog rows", () => {
    const choices = getDestinationChoices(origin, "四ツ谷", false, "");
    expect(choices.common).toContain("四ツ谷");
    expect(choices.common).toEqual(["四ツ谷"]);
  });

  it("only offers other-line stations when requested and searched", () => {
    const hidden = getDestinationChoices(origin, "静岡", false, "");
    expect(hidden.other).toEqual([]);
    const shown = getDestinationChoices(origin, "静岡", true, "");
    expect(shown.common.length + shown.other.length).toBeGreaterThan(0);
    expect(new Set(shown.other).size).toBe(shown.other.length);
    expect(shown.other).toContain("静岡");
  });

  it("retains a known ticket destination even if it is outside the filtered list", () => {
    const choices = getDestinationChoices(origin, "不存在", false, "静岡");
    expect(choices.selected).toBe("静岡");
  });
});
