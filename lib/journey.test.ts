import { describe, expect, it } from "vitest";
import { CATALOG, lineFor, playbackFixes, searchStationsExact, stationsOnPath } from "./catalog";
import { pointAtChainage, projectOntoLine } from "./geo";
import { buildTicketJourney, proposeTicketJourneys, type JourneyOption, type TicketJourney } from "./journey";
import { initialState, step } from "./matcher";
import { applyOcrText } from "./ocr-match";
import { interpretTicketDocument } from "./ocr-layout";
import fixtures from "./ocr-layout.fixtures.json";

const fixture = interpretTicketDocument(fixtures[0]);
function ticket(origin = "品川", destination = "静岡", service: string | null = fixture.trainName) {
  // Explicit fields obtained from the provided ticket fixture, not arbitrary OCR word order.
  return applyOcrText([
    `乗車駅: ${origin}`, `到着駅: ${destination}`,
    service ? `列車名: ${service}` : "",
    `発車時刻: ${fixture.departureTime}`, `到着時刻: ${fixture.arrivalTime}`,
    `乗車日: ${fixture.travelDate}`,
  ].join("\n"));
}
function option(origin = "品川", destination = "静岡", service: string | null = fixture.trainName): JourneyOption {
  const proposal = proposeTicketJourneys(ticket(origin, destination, service));
  expect(proposal.reason).toBeNull();
  const result = proposal.options.find((candidate) => candidate.origin.line === "東海道新幹線");
  expect(result).toBeDefined();
  return result!;
}
function journey(origin = "品川", destination = "静岡", service: string | null = fixture.trainName): TicketJourney {
  const result = buildTicketJourney(option(origin, destination, service));
  expect(result).not.toBeNull();
  return result!;
}

const physical = ["品川", "新横浜", "小田原", "熱海", "三島", "新富士", "静岡"];

describe("ticket journey proposals", () => {
  it("turns the provided labeled KODAMA 663 ticket into a warned, official stop reminder", () => {
    const parsed = ticket();
    expect(parsed).toMatchObject({ departureStation: "品川", arrivalStation: "静岡", trainName: "KODAMA 663", departureTime: "14:34", arrivalTime: "15:51", travelDate: fixture.travelDate!.normalize("NFKC"), selected: null });
    const proposal = proposeTicketJourneys(parsed);
    expect(proposal.options).toHaveLength(1);
    const selected = proposal.options[0];
    expect(selected).toMatchObject({ origin: { id: "p1188:004092", pathId: "p1188", lineIndex: 1, rideable: false }, destination: { id: "p1188:006129", lineIndex: 7, rideable: false }, direction: "forward", officialStops: physical });
    expect(selected.rows.map((row) => row.name)).toEqual(physical);
    const built = buildTicketJourney(selected)!;
    expect(built).toMatchObject({ destinationIndex: 6, triggerIndex: 4, startMode: "warn", stopProof: "official" });
    expect(built.line.stations[built.triggerIndex].name).toBe("三島");
    expect(parsed.selected).toBeNull();
  });

  it("orients reverse travel and warns rather than blocking raw destination index 1", () => {
    const built = journey("静岡", "品川");
    expect(built.option.direction).toBe("reverse");
    expect(built.option.destination.lineIndex).toBe(1);
    expect(built.line.stations.map((station) => station.name)).toEqual([...physical].reverse());
    expect(built.rows.map((row) => row.lineIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(built).toMatchObject({ destinationIndex: 6, triggerIndex: 4, startMode: "warn", stopProof: "official" });
    expect(built.line.stations[built.triggerIndex].name).toBe("小田原");
  });

  it.each([1, 2, 3, 4])("preserves fare-ticket %s origin and requests a destination without price inference", (index) => {
    const parsed = interpretTicketDocument(fixtures[index]);
    const proposal = proposeTicketJourneys(parsed);
    expect(proposal).toEqual({ originName: parsed.departureStation, destinationName: null, options: [], reason: "need-destination", failure: null });
    expect(parsed.departureStation).not.toBeNull();
    expect(parsed.trainName).toBeNull();
  });

  it("uses an exact destination override, preserving a fare origin and requiring confirmed calls", () => {
    const fare = applyOcrText("乗車駅: 品川\n品川から380円区間");
    const proposal = proposeTicketJourneys(fare, "静岡");
    expect(proposal).toMatchObject({ originName: "品川", destinationName: "静岡", reason: null });
    for (const candidate of proposal.options) {
      expect(candidate.serviceName).toBeNull();
      expect(candidate.officialStops).toBeNull();
      expect(buildTicketJourney(candidate)).toBeNull();
    }
    expect(proposeTicketJourneys(fare, "静岡駅").reason).toBe("coverage-unavailable");
  });

  it("returns precise missing-endpoint and same-station reasons", () => {
    expect(proposeTicketJourneys(applyOcrText("到着駅: 静岡")).reason).toBe("need-origin");
    expect(proposeTicketJourneys(applyOcrText("乗車駅: 品川")).reason).toBe("need-destination");
    expect(proposeTicketJourneys(ticket("品川", "品川")).reason).toBe("same-station");
    expect(proposeTicketJourneys(ticket(), "").reason).toBe("need-destination");
  });

  it("reports missing Kyoto Shinkansen geometry as coverage, never as a nonexistent direct train", () => {
    expect(searchStationsExact("京都").find((row) => row.line === "東海道新幹線")?.pathId).toBeNull();
    expect(proposeTicketJourneys(ticket("品川", "京都"))).toMatchObject({
      originName: "品川", destinationName: "京都", options: [], reason: "coverage-unavailable",
      failure: { kind: expect.any(String) },
    });
  });

  it("joins only exact endpoints with the same non-null path, company and line", () => {
    const proposal = proposeTicketJourneys(ticket("品川", "静岡", null));
    expect(proposal.options.length).toBeGreaterThan(0);
    for (const candidate of proposal.options) {
      expect(candidate.origin.name).toBe("品川");
      expect(candidate.destination.name).toBe("静岡");
      expect(candidate.origin.pathId).not.toBeNull();
      expect(candidate.destination.pathId).toBe(candidate.origin.pathId);
      expect(candidate.destination.company).toBe(candidate.origin.company);
      expect(candidate.destination.line).toBe(candidate.origin.line);
    }
    expect(proposeTicketJourneys(ticket("品川", "青梅", null)).reason).toBe("coverage-unavailable");
  });

  it("uses the line geometry index for a long path whose station rows start above zero", () => {
    const proposal = proposeTicketJourneys(ticket("品川", "田端", null));
    expect(proposal.reason).toBeNull();
    expect(proposal.failure).toBeNull();
    const selected = proposal.options.find((candidate) => candidate.origin.line === "山手線");
    expect(selected).toBeDefined();
    expect(selected!.baseLine.stations[0].name).toBe("品川");
    expect(selected!.baseLine.stations.at(-1)?.name).toBe("田端");
    expect(selected!.rows).toHaveLength(17);
    expect(buildTicketJourney(selected!, { allStops: true })).toMatchObject({ startMode: "warn" });
  });

  it("connects 鳥羽 to 松阪 through the same-company 鳥羽線 and 山田線 without asking which 松阪", () => {
    const proposal = proposeTicketJourneys(ticket("鳥羽", "松阪", null));
    expect(proposal.reason).toBeNull();
    expect(proposal.options).toHaveLength(1);
    const selected = proposal.options[0];
    expect(selected.origin).toMatchObject({ name: "鳥羽", company: "近畿日本鉄道", line: "鳥羽線" });
    expect(selected.destination).toMatchObject({ name: "松阪", company: "近畿日本鉄道", line: "山田線" });
    expect(selected.pathIds).toEqual(["p171", "p150"]);
    expect(selected.rows.map((row) => row.name)).toEqual([
      "鳥羽", "池の浦", "朝熊", "五十鈴川", "宇治山田", "伊勢市", "宮町", "小俣",
      "明野", "明星", "斎宮", "漕代", "櫛田", "東松阪", "松阪",
    ]);
    const built = buildTicketJourney(selected, { allStops: true })!;
    expect(built).toMatchObject({ destinationIndex: 14, triggerIndex: 12, startMode: "warn" });
    expect(built.line.stations[built.triggerIndex].name).toBe("櫛田");
    expect(built.line.stations.map((station) => station.name)).toContain("宇治山田");
  });

  it.each(["こだま663号", "KODAMA 663", "ひかり 501号", "HIKARI 501", "のぞみ 1号", "NOZOMI 1"])("filters complete service %s to its route family", (service) => {
    const proposal = proposeTicketJourneys(ticket("東京", "名古屋", service));
    expect(proposal.reason).toBeNull();
    expect(proposal.options.length).toBeGreaterThan(0);
    expect(proposal.options.every((candidate) => ["東海道新幹線", "山陽新幹線"].includes(candidate.origin.line))).toBe(true);
  });

  it("does not turn ticket timestamps into timers or change route estimates", () => {
    const parsed = ticket();
    const before = proposeTicketJourneys(parsed);
    const changed = proposeTicketJourneys({ ...parsed, travelDate: "2001年8月9日", departureTime: "00:01", arrivalTime: "23:59" });
    expect(changed).toEqual(before);
  });
});

describe("physical track and immutability", () => {
  it.each([["品川", "静岡"], ["静岡", "品川"]])("clips and rebases every source track vertex for %s to %s", (origin, destination) => {
    const source = lineFor("p1188")!;
    const built = journey(origin, destination);
    const line = built.line;
    const from = built.option.origin.lineIndex!;
    const to = built.option.destination.lineIndex!;
    const sign = to > from ? 1 : -1;
    const start = source.chainageM[from];
    const end = source.chainageM[to];
    const length = Math.abs(end - start);
    const middle = source.vertices!.filter((vertex) => vertex.alongM > Math.min(start, end) && vertex.alongM < Math.max(start, end));
    if (sign < 0) middle.reverse();
    expect(line.vertices!.slice(1, -1)).toEqual(middle.map((vertex) => ({ ...vertex, alongM: sign * (vertex.alongM - start) })));
    expect(line.vertices![0]).toEqual({ ...pointAtChainage(source, start), alongM: 0 });
    expect(line.vertices!.at(-1)).toEqual({ ...pointAtChainage(source, end), alongM: length });
    expect(line.chainageM[0]).toBe(0);
    expect(line.chainageM.at(-1)).toBeCloseTo(length, 6);
    expect(length).toBeGreaterThan(100_000);
    expect(length).toBeLessThan(250_000);
    for (let i = 1; i < line.vertices!.length; i++) expect(line.vertices![i].alongM).toBeGreaterThan(line.vertices![i - 1].alongM);
    for (let i = 1; i < line.chainageM.length; i++) {
      const gap = line.chainageM[i] - line.chainageM[i - 1];
      expect(gap).toBeGreaterThan(0);
      expect(line.radiusM[i] + line.radiusM[i - 1]).toBeLessThan(gap);
    }
    expect(line.radiusM.every((radius) => radius > 0 && radius <= 250)).toBe(true);
    const gaps = source.gapSeconds.slice(Math.min(from, to), Math.max(from, to));
    expect(line.gapSeconds).toEqual(sign > 0 ? gaps : gaps.reverse());
  });

  it("projects a real curved-track fix inside 80m instead of using station chords", () => {
    const line = journey().line;
    const chords = { ...line, vertices: undefined };
    const fix = line.vertices!.reduce((best, vertex) => projectOntoLine(vertex, chords).crossM > projectOntoLine(best, chords).crossM ? vertex : best);
    expect(projectOntoLine(fix, chords).crossM).toBeGreaterThan(150);
    expect(projectOntoLine(fix, line).crossM).toBeLessThan(80);
  });

  it("does not mutate canonical catalog rows, source geometry or the proposal while building", () => {
    const originalRows = stationsOnPath("p1188");
    const snapshot = structuredClone(originalRows);
    const source = lineFor("p1188")!;
    const sourceSnapshot = structuredClone(source);
    const selected = option("静岡", "品川");
    const optionSnapshot = structuredClone(selected);
    const built = buildTicketJourney(selected)!;
    expect(selected).toEqual(optionSnapshot);
    expect(originalRows).toEqual(snapshot);
    expect(source).toEqual(sourceSnapshot);
    expect(lineFor("p1188")).toEqual(sourceSnapshot);
    expect(selected.origin).not.toBe(originalRows.find((row) => row.id === selected.origin.id));
    expect(selected.rows[0]).not.toBe(originalRows.find((row) => row.id === selected.rows[0].id));
    built.line.stations[0].lat = 0;
    built.line.vertices![0].lat = 0;
    built.rows[0].lineIndex = 99;
    expect(selected).toEqual(optionSnapshot);
    expect(stationsOnPath("p1188")).toEqual(snapshot);
  });
});

describe("service calls and confirmation", () => {
  it.each([null, "UNKNOWN 37", "KODAMA", "KODAMA 663 extra", "HIKARI 501", "ひかり501号"])("requires a user stop pattern for %s", (service) => {
    const selected = option("品川", "静岡", service);
    expect(selected.officialStops).toBeNull();
    expect(buildTicketJourney(selected)).toBeNull();
    const built = buildTicketJourney(selected, { allStops: true })!;
    expect(built).toMatchObject({ startMode: "warn", stopProof: "user-confirmed", triggerIndex: 4 });
    expect(built.line.stations.map((station) => station.name)).toEqual(physical);
  });

  it("accepts only a strict ordered subset including origin and destination and aggregates gaps", () => {
    const selected = option("品川", "静岡", "HIKARI 501");
    const built = buildTicketJourney(selected, { stopNames: ["品川", "三島", "静岡"] })!;
    expect(built).toMatchObject({ destinationIndex: 2, triggerIndex: 0, stopProof: "user-confirmed" });
    expect(built.rows.map((row) => row.name)).toEqual(["品川", "三島", "静岡"]);
    expect(built.line.gapSeconds).toEqual([
      selected.baseLine.gapSeconds.slice(0, 4).reduce((a, b) => a + b, 0),
      selected.baseLine.gapSeconds.slice(4).reduce((a, b) => a + b, 0),
    ]);
    expect(built.line.vertices).toEqual(selected.baseLine.vertices);
    for (const stopNames of [
      [], ["品川", "静岡"], ["新横浜", "三島", "静岡"], ["品川", "三島", "新富士"],
      ["品川", "未知駅", "静岡"], ["品川", "三島", "三島", "静岡"], ["品川", "三島", "小田原", "静岡"],
    ]) expect(buildTicketJourney(selected, { stopNames })).toBeNull();
  });

  it("Nozomi counts only official calls while preserving all non-calling track vertices", () => {
    const selected = option("東京", "名古屋", "NOZOMI 1");
    expect(selected.rows).toHaveLength(13);
    expect(selected.officialStops).toEqual(["東京", "品川", "新横浜", "名古屋"]);
    const built = buildTicketJourney(selected)!;
    expect(built.line.stations.map((station) => station.name)).toEqual(selected.officialStops);
    expect(built).toMatchObject({ destinationIndex: 3, triggerIndex: 1, stopProof: "official", startMode: "warn" });
    expect(built.line.stations[built.triggerIndex].name).toBe("品川");
    expect(built.line.vertices).toEqual(selected.baseLine.vertices);
    expect(built.line.gapSeconds).toEqual([
      selected.baseLine.gapSeconds[0], selected.baseLine.gapSeconds[1],
      selected.baseLine.gapSeconds.slice(2).reduce((a, b) => a + b, 0),
    ]);
    expect(built.line.radiusM).toEqual([0, 1, 2, 12].map((index) => selected.baseLine.radiusM[index]));
    expect(journey("名古屋", "東京", "のぞみ1号").line.stations.map((station) => station.name)).toEqual(["名古屋", "新横浜", "品川", "東京"]);
  });

  it.each([["品川", "静岡"], ["小田原", "名古屋"]])("rejects a non-calling Nozomi endpoint %s to %s", (origin, destination) => {
    expect(proposeTicketJourneys(ticket(origin, destination, "NOZOMI 1"))).toMatchObject({
      originName: origin, destinationName: destination, options: [], reason: "service-does-not-stop",
      failure: { kind: "service-skip" },
    });
  });

  it("does not build a one-edge reminder, but two service edges can trigger at the origin", () => {
    expect(buildTicketJourney(option("品川", "新横浜"))).toBeNull();
    expect(buildTicketJourney(option("新横浜", "名古屋", "NOZOMI 1"))).toBeNull();
    expect(journey("品川", "小田原").triggerIndex).toBe(0);
  });

  it("uses original grades instead of trusting rebased or altered row copies", () => {
    const selected = option("静岡", "品川");
    selected.rows.forEach((row) => { row.grade = "A"; row.reason = "auto"; row.rideable = true; });
    expect(buildTicketJourney(selected)?.startMode).toBe("warn");
    const unavailable = CATALOG.find((row) => row.grade === "C" && row.pathId === null)!;
    selected.rows[1].id = unavailable.id;
    expect(buildTicketJourney(selected)?.startMode).toBe("blocked");
  });

  it("allows a confirmed A-grade journey in both directions, even with raw destination index zero", () => {
    for (const [origin, destination] of [["福生", "青梅"], ["青梅", "福生"]]) {
      const proposal = proposeTicketJourneys(ticket(origin, destination, null));
      const selected = proposal.options.find((candidate) => candidate.origin.line === "青梅線")!;
      expect(selected).toBeDefined();
      expect(buildTicketJourney(selected)).toBeNull();
      expect(buildTicketJourney(selected, { allStops: true })?.startMode).toBe("auto");
    }
  });
});

describe("oriented matcher playback", () => {
  it.each([
    ["品川", "静岡", "三島", "KODAMA 663"], ["静岡", "品川", "小田原", "KODAMA 663"],
    ["東京", "名古屋", "品川", "NOZOMI 1"], ["名古屋", "東京", "新横浜", "NOZOMI 1"],
  ])("%s to %s produces exactly one formal alert at %s and arrives without asks", (origin, destination, trigger, service) => {
    const built = journey(origin, destination, service);
    const fixes = playbackFixes(built.line, 100, 1000, 1_700_000_000_000);
    let state = initialState();
    const alerts: string[] = [];
    let arrivals = 0;
    let asks = 0;
    let maxProgress = 0;
    const length = built.line.chainageM[built.destinationIndex];
    for (const fix of fixes) {
      const result = step(state, { fix, nowMs: fix.atMs }, built.line, built.destinationIndex, 2);
      state = result.state;
      if (result.event.formal) alerts.push(built.line.stations[state.here!].name);
      if (result.event.arrived) arrivals++;
      if (result.event.ask) asks++;
      expect(state.status).not.toBe("wrong-line");
      expect(state.lastGood?.c).toBeGreaterThanOrEqual(0);
      expect(state.lastGood?.c).toBeLessThanOrEqual(length + 0.1);
      maxProgress = Math.max(maxProgress, state.lastGood?.c ?? 0);
    }
    expect(alerts).toEqual([trigger]);
    expect(arrivals).toBe(1);
    expect(asks).toBe(0);
    expect(state.arrived).toBe(true);
    expect(state.here).toBe(built.destinationIndex);
    expect(state.frontier).toBe(built.destinationIndex);
    expect(maxProgress).toBeGreaterThan(length - 100);
    expect(maxProgress).toBeLessThanOrEqual(length);
  });
});
