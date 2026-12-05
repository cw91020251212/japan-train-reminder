import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { autoRouteTransferCount, planAutoTransfer } from "./auto-transfer";
import { autoRouteLineColor, buildAutoRouteDiagram } from "./auto-route-diagram";

function pick(name: string, line: string) {
  const row = CATALOG.find((station) => station.name === name && station.line.includes(line));
  if (!row) throw new Error(`missing station ${name} ${line}`);
  return row;
}

function route(originName: string, originLine: string, destinationName: string, destinationLine: string, index = 0) {
  const routes = planAutoTransfer(pick(originName, originLine), pick(destinationName, destinationLine));
  expect(routes.length).toBeGreaterThan(index);
  return routes[index];
}

describe("buildAutoRouteDiagram", () => {
  it("shows the walk from the boarding station to the first platform", () => {
    const data = buildAutoRouteDiagram(route("大阪", "大阪環状線", "心斎橋", "御堂筋線"));
    expect(data.points.map((point) => point.name)).toEqual(["大阪", "梅田", "淀屋橋", "本町", "心斎橋"]);
    expect(data.points[0].kind).toBe("origin");
    expect(data.points[1].kind).toBe("transfer");
    expect(data.points[1].transfer?.from.name).toBe("大阪");
    expect(data.points[1].transfer?.to.name).toBe("梅田");
    expect(data.points[1].transfer?.distanceM).toBeGreaterThan(150);
    expect(data.points[data.points.length - 1].kind).toBe("destination");
    expect(data.points[1].top - data.points[0].top).toBeGreaterThan(38);
    expect(data.contentHeight).toBeGreaterThan(200);
  });

  it("puts a same-name transfer on one row and keeps the whole 15-stop route", () => {
    const transferRoute = route("品川", "山手線", "羽田空港第1ターミナル", "東京モノレール");
    const data = buildAutoRouteDiagram(transferRoute);
    expect(transferRoute.totalStops).toBe(12);
    expect(data.legs).toHaveLength(3);
    expect(data.points).toHaveLength(13);
    expect(new Set(data.points.map((point) => point.name)).size).toBe(13);
    expect(data.points.filter((point) => point.kind === "transfer").map((point) => point.name)).toEqual(["大崎", "天王洲アイル"]);
    expect(data.points[0].kind).toBe("origin");
    expect(data.points[data.points.length - 1].kind).toBe("destination");
    expect(autoRouteTransferCount(transferRoute)).toBe(2);
  });

  it("marks a walk after the last train as the destination, not another transfer", () => {
    const transferRoute = route("大阪", "大阪環状線", "心斎橋", "御堂筋線", 1);
    const data = buildAutoRouteDiagram(transferRoute);
    const last = data.points[data.points.length - 1];
    expect(last.kind).toBe("destination");
    expect(last.transfer?.sameName).toBe(true);
    expect(autoRouteTransferCount(transferRoute)).toBe(1);
    expect(data.points.filter((point) => point.kind === "transfer")).toHaveLength(1);
  });

  it("handles a direct route with no transfer", () => {
    const data = buildAutoRouteDiagram(route("梅田", "御堂筋線", "心斎橋", "御堂筋線"));
    expect(data.points.map((point) => point.name)).toEqual(["梅田", "淀屋橋", "本町", "心斎橋"]);
    expect(data.points[0].kind).toBe("origin");
    expect(data.points[data.points.length - 1].kind).toBe("destination");
    expect(data.points.some((point) => point.kind === "transfer")).toBe(false);
    expect(data.legs).toHaveLength(1);
  });

  it("returns stable line colours and readable fallbacks", () => {
    expect(autoRouteLineColor("東日本旅客鉄道", "山手線")).toBe("#7ab929");
    expect(autoRouteLineColor("東京地下鉄", "4号線丸ノ内線")).toBe("#d7193f");
    expect(autoRouteLineColor("東日本旅客鉄道", "山手線")).toBe(autoRouteLineColor("東日本旅客鉄道", "山手線", 4));
    expect(autoRouteLineColor("不知名會社", "不知名線", 2)).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
