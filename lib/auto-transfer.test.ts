import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { planAutoTransfer } from "./auto-transfer";

function pick(name: string, line: string) {
  const row = CATALOG.find((station) => station.name === name && station.line.includes(line));
  if (!row) throw new Error(`missing station ${name} ${line}`);
  return row;
}

function firstRoute(originName: string, originLine: string, destinationName: string, destinationLine: string) {
  const routes = planAutoTransfer(pick(originName, originLine), pick(destinationName, destinationLine));
  expect(routes.length).toBeGreaterThan(0);
  return routes[0];
}

describe("planAutoTransfer", () => {
  it("finds the 大阪環状線 to 御堂筋線 transfer at 大阪/梅田", () => {
    const route = firstRoute("大阪", "大阪環状線", "心斎橋", "御堂筋線");
    expect(route.transferCount).toBe(1);
    expect(route.transfers[0].from.name).toBe("大阪");
    expect(route.transfers[0].to.name).toBe("梅田");
    expect(route.legs[0].option.origin.name).toBe("梅田");
    expect(route.legs[0].option.destination.name).toBe("心斎橋");
  });

  it("finds the 新宿中央線 to 丸ノ内線 transfer at 新宿", () => {
    const route = firstRoute("新宿", "中央線", "東京", "丸ノ内線");
    expect(route.transferCount).toBe(1);
    expect(route.transfers[0].from.name).toBe("新宿");
    expect(route.transfers[0].to.name).toBe("新宿");
    expect(route.legs[0].option.origin.name).toBe("新宿");
    expect(route.legs[0].option.destination.name).toBe("東京");
  });

  it("returns two legs for 四条烏丸線 to 三条京阪東西線", () => {
    const route = firstRoute("四条", "烏丸線", "三条京阪", "東西線");
    expect(route.transferCount).toBe(1);
    expect(route.transfers[0].from.name).toBe("烏丸御池");
    expect(route.legs).toHaveLength(2);
    expect(route.legs[0].option.destination.name).toBe("烏丸御池");
    expect(route.legs[1].option.origin.name).toBe("烏丸御池");
    expect(route.legs[1].option.destination.name).toBe("三条京阪");
  });

  it("finds the 横浜根岸線 to みなとみらい transfer at 横浜", () => {
    const route = firstRoute("横浜", "根岸線", "元町・中華街", "みなとみらい");
    expect(route.transferCount).toBe(1);
    expect(route.transfers[0].from.name).toBe("横浜");
    expect(route.transfers[0].to.name).toBe("横浜");
    expect(route.legs).toHaveLength(1);
  });

  it("finds the 名古屋東山線 to 名古屋本線 transfer via 名鉄名古屋", () => {
    const route = firstRoute("名古屋", "東山線", "金山", "名古屋本線");
    expect(route.transferCount).toBe(1);
    expect(route.transfers[0].from.name).toBe("名古屋");
    expect(route.transfers[0].to.name).toBe("名鉄名古屋");
    expect(route.legs[0].option.origin.name).toBe("名鉄名古屋");
    expect(route.legs[0].option.destination.name).toBe("金山");
  });

  it("finds a two-transfer route from 品川 to 羽田空港", () => {
    const route = firstRoute("品川", "山手線", "羽田空港第1ターミナル", "東京モノレール");
    expect(route.transferCount).toBe(2);
    expect(route.legs).toHaveLength(3);
    expect(route.transfers.map((link) => link.from.name)).toEqual(["大崎", "天王洲アイル"]);
    expect(route.legs[2].option.destination.name).toBe("羽田空港第1ターミナル");
  });

  it("finds a three-transfer route from 博多 to 松山", () => {
    const route = firstRoute("博多", "九州新幹線", "松山", "糸田線");
    expect(route.transferCount).toBe(3);
    expect(route.legs).toHaveLength(4);
    expect(route.transfers.map((link) => link.from.name)).toEqual(["久留米", "夜明", "田川後藤寺"]);
    expect(route.legs.map((leg) => leg.option.origin.line)).toEqual([
      "九州新幹線", "久大線", "日田彦山線", "糸田線",
    ]);
    expect(route.legs[3].option.destination.name).toBe("松山");
  });

  it("handles a direct same-line journey without a transfer", () => {
    const routes = planAutoTransfer(pick("梅田", "御堂筋線"), pick("心斎橋", "御堂筋線"));
    expect(routes.length).toBeGreaterThan(0);
    expect(routes[0].transferCount).toBe(0);
    expect(routes[0].legs[0].option.origin.name).toBe("梅田");
    expect(routes[0].legs[0].option.destination.name).toBe("心斎橋");
  });

  it("does not return impossible routes for stations without a path", () => {
    const orphan = CATALOG.find((station) => station.pathId === null);
    expect(orphan).toBeTruthy();
    expect(planAutoTransfer(orphan!, pick("東京", "丸ノ内線"))).toEqual([]);
  });
});
