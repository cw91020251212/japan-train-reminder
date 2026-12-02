import { describe, expect, it } from "vitest";
import { searchStations, searchStationsExact, startMode } from "./catalog";
import { applyOcrText, ticketServiceLines } from "./ocr-match";

describe("ticket OCR parsing", () => {
  it("does not choose between conflicting explicit or role time fields", () => {
    expect(applyOcrText("発車時刻: 14:34\n発車時刻: 16:00").departureTime).toBeNull();
    expect(applyOcrText("到着時刻: 15:51\n16:01着").arrivalTime).toBeNull();
    expect(applyOcrText("発車時刻\n発車時刻\n14:34\n16:00").departureTime).toBeNull();
  });
  it("rejects invalid labeled times even if another source has a valid time", () => {
    expect(applyOcrText("到着時刻: 24:90").arrivalTime).toBeNull();
    expect(applyOcrText("到着時刻: 24:90\n15:51着").arrivalTime).toBeNull();
  });
  it("does not choose between contradictory train or route labels", () => {
    expect(applyOcrText("列車: KODAMA 663\n列車: KODAMA 665").trainName).toBeNull();
    expect(applyOcrText("列車: KODAMA 663\nKODAMA 665").trainName).toBeNull();
    expect(applyOcrText("経由: 東海道\n経由: 山陽").routeHint).toBeNull();
  });
  it("narrows only complete known Kodama service names to the verified line family", () => {
    expect(ticketServiceLines("KODAMA 663")).toEqual(["東海道新幹線", "山陽新幹線"]);
    expect(ticketServiceLines("こだま６６３号")).toEqual(["東海道新幹線", "山陽新幹線"]);
    expect(ticketServiceLines("KODAMA")).toBeNull();
    expect(ticketServiceLines("KODANNA 663")).toBeNull();
    expect(ticketServiceLines(null)).toBeNull();
    const rows = searchStationsExact("静岡").filter((row) => ticketServiceLines("KODAMA 663")!.includes(row.line));
    expect(rows).toHaveLength(1);
    expect(rows[0].line).toBe("東海道新幹線");
  });
  it("extracts explicit ticket fields without selecting a station", () => {
    const raw = "乗車駅：東京駅\n到着駅：新大阪駅\n列車名：のぞみ１２３号\n発車時刻：９：００\n到着時刻：１１：３０\n乗車日：１２月３１日";
    const parsed = applyOcrText(raw);
    expect(parsed).toMatchObject({
      query: "新大阪",
      selected: null,
      departureStation: "東京",
      arrivalStation: "新大阪",
      trainName: "のぞみ123号",
      departureTime: "9:00",
      arrivalTime: "11:30",
      travelDate: "12月31日",
      ticketKind: "destination",
      fareZoneText: null,
      rawText: raw,
    });
    const candidates = searchStationsExact(parsed.arrivalStation!);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((row) => row.name === "新大阪")).toBe(true);
    expect(candidates.some((row) => row.name === "新大阪" && startMode(row) !== "blocked")).toBe(true);
  });

  it("recognizes an explicit origin-to-destination arrow", () => {
    expect(applyOcrText("東京駅 → 新大阪駅")).toMatchObject({
      query: "新大阪",
      departureStation: "東京",
      arrivalStation: "新大阪",
      selected: null,
    });
  });

  it("keeps an exact station when its labeled field also contains a time", () => {
    expect(applyOcrText("到着駅：新大阪駅 11:30")).toMatchObject({
      query: "新大阪",
      arrivalStation: "新大阪",
      arrivalStationText: "新大阪",
    });
    expect(applyOcrText("到着駅：新大阪西口 11:30").arrivalStation).toBeNull();
  });

  it("pairs split-column labels and values, but does not autocorrect a misread station", () => {
    const raw = [
      "乗車駅", "到着駅", "列車名", "乗車日", "発車時刻", "到着時刻",
      "東京駅", "新大孤駅", "のぞみ 123号", "2026年12月31日", "09:00", "11:30",
    ].join("\n");
    const parsed = applyOcrText(raw);
    expect(parsed).toMatchObject({
      departureStation: "東京",
      departureStationText: "東京",
      arrivalStation: null,
      arrivalStationText: "新大孤",
      trainName: "のぞみ 123号",
      travelDate: "2026年12月31日",
      departureTime: "09:00",
      arrivalTime: "11:30",
      query: "",
    });
  });

  it("allows an isolated exact station as a manual candidate, not a selection", () => {
    const parsed = applyOcrText("青 梅駅\n");
    expect(parsed.query).toBe("青梅");
    expect(parsed.arrivalStation).toBeNull();
    expect(parsed.selected).toBeNull();
    const candidates = searchStationsExact(parsed.query);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((row) => row.name === "青梅")).toBe(true);
  });

  it("does not guess from a long ticket, a fare zone, noise, or English station text", () => {
    expect(applyOcrText("東京 乗車\n新大阪 着\nのぞみ123号").query).toBe("");
    expect(applyOcrText("東京都区内").query).toBe("");
    expect(applyOcrText("これは駅名ではない xyz").query).toBe("");
    expect(applyOcrText("Ome Station").query).toBe("");
    expect(applyOcrText("   ").query).toBe("");
    expect(searchStationsExact("新")).toEqual([]);
  });

  it("reads a Kanji ticket route with a known service and unlabelled role times", () => {
    const raw = "新幹線特急券\n熱海 ▶ 名古屋\nAUG.9\nKODAMA 663\n09:37発\n11:16着\n3号車 8番A席";
    expect(applyOcrText(raw)).toMatchObject({
      departureStation: "熱海",
      departureStationText: "熱海",
      arrivalStation: "名古屋",
      arrivalStationText: "名古屋",
      trainName: "KODAMA 663",
      departureTime: "09:37",
      arrivalTime: "11:16",
      travelDate: "8月9日（年不明）",
      ticketKind: "destination",
      fareZoneText: null,
      query: "名古屋",
      selected: null,
      rawText: raw,
    });
  });

  it.each(["▶", "►", "▸", "▷", ">", "->", "→", "⇒", "➝", "➡", "〜", "～"])(
    "recognizes the same-line %s delimiter",
    (arrow) => {
      expect(applyOcrText(`東京駅 ${arrow} 新大阪駅`)).toMatchObject({
        departureStation: "東京", arrivalStation: "新大阪", query: "新大阪", selected: null,
      });
    },
  );

  it.each(["東京駅 ▶\n新大阪駅", "東京駅\n▶ 新大阪駅", "東京駅\n▶\n新大阪駅"])(
    "recognizes only immediately adjacent split-arrow layouts: %s",
    (raw) => {
      expect(applyOcrText(raw)).toMatchObject({
        departureStation: "東京", arrivalStation: "新大阪", query: "新大阪",
      });
    },
  );

  it.each([
    ["熱\n海", "１４０ 円 区 間", "熱海", "140円区間"],
    ["代\n々\n木", "１ ５ ０円区間", "代々木", "150円区間"],
    ["京\n都", "１９０円区間", "京都", "190円区間"],
    ["国\n立", "２３０円区間", "国立", "230円区間"],
  ])("reads the vertical fare-zone origin %s without inventing a destination", (origin, fare, station, fareZoneText) => {
    const raw = `乗車券\n${origin}\nから\n${fare}\n発売当日限り有効`;
    expect(applyOcrText(raw)).toMatchObject({
      departureStation: station,
      departureStationText: station,
      arrivalStation: null,
      arrivalStationText: null,
      ticketKind: "fare-zone",
      fareZoneText,
      query: "",
      selected: null,
      rawText: raw,
    });
  });

  it.each(["熱海 ▶ １４０円区間", "熱海から 140 円区間", "熱海\n140円区間"])(
    "keeps a fare-zone marker separate from station destinations: %s",
    (raw) => {
      expect(applyOcrText(raw)).toMatchObject({
        departureStation: "熱海", arrivalStation: null, arrivalStationText: null,
        ticketKind: "fare-zone", fareZoneText: "140円区間", query: "",
      });
    },
  );

  it("preserves an unknown arrow destination without aliases or fuzzy corrections", () => {
    expect(applyOcrText("東京 ▶ 新大孤駅")).toMatchObject({
      departureStation: "東京", arrivalStation: null, arrivalStationText: "新大孤",
      ticketKind: "destination", query: "",
    });
    expect(applyOcrText("TOKYO ▶ SHIN-OSAKA")).toMatchObject({
      departureStation: null, departureStationText: "TOKYO",
      arrivalStation: null, arrivalStationText: "SHIN-OSAKA", query: "",
    });
  });

  it.each([
    "東京 ▶ 新大阪\n京都 ▶ 名古屋",
    "東京 ▶ 新大阪\n京都 ▶ 新大阪",
    "乗車駅：京都\n到着駅：新大阪\n東京 ▶ 新大阪",
    "到着駅：新大阪\n到着駅：名古屋",
  ])("does not choose the first conflicting explicit route: %s", (raw) => {
    expect(applyOcrText(raw)).toMatchObject({
      departureStation: null, departureStationText: null,
      arrivalStation: null, arrivalStationText: null, query: "", ticketKind: "unknown",
    });
  });

  it("accepts repeated agreeing routes", () => {
    expect(applyOcrText("東京 ▶ 新大阪\n東京駅 → 新大阪駅").query).toBe("新大阪");
  });

  it.each([
    "東京\n新大阪\nKODAMA 663", "熱\n海\n代\n々\n木", "熱\n海\n注意\n140円区間",
    "東京 ▶\n\n新大阪", "東京 ▶\n09:00\n新大阪", "東京\n注意\n▶\n新大阪",
    "東京 ▶ 新大阪 ▶ 名古屋", "東京 ▶ 140円区間\n新大阪", "領収書 ▶ 新大阪",
  ])("does not search distant station names or arrow noise: %s", (raw) => {
    expect(applyOcrText(raw).query).toBe("");
  });

  it("recognizes only anchored known services and valid role times", () => {
    expect(applyOcrText("こだま６６３\n９：３７発\n１１：１６着")).toMatchObject({
      trainName: "こだま663", departureTime: "9:37", arrivalTime: "11:16",
    });
    expect(applyOcrText("広告 KODAMA 663\n不明663\n24:00発\n12:60着\n09:00\n11:16")).toMatchObject({
      trainName: null, departureTime: null, arrivalTime: null,
    });
  });

  it("requires train/time context for an unlabelled month-day and never invents a year", () => {
    expect(applyOcrText("AUG.9").travelDate).toBeNull();
    expect(applyOcrText("東京 ▶ 新大阪\nAUG.9").travelDate).toBeNull();
    expect(applyOcrText("09:00発\nAUG.9").travelDate).toBe("8月9日（年不明）");
    expect(applyOcrText("KODAMA 663\nFEB.30").travelDate).toBeNull();
    expect(applyOcrText("KODAMA 663\nAUG.9\nAUG.10").travelDate).toBeNull();
  });

  it("keeps broad manual search separate and ranks exact names first", () => {
    const rows = searchStations("新宿");
    expect(rows[0].name).toBe("新宿");
    expect(rows.length).toBeGreaterThan(1);
  });
});
