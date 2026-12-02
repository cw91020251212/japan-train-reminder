import { stationNamesByLength } from "./catalog";

export type OcrMatch = {
  /** A safe query only when a destination label or a standalone station name was read. */
  query: string;
  /** OCR cannot select a row or start a trip. */
  selected: null;
  departureStation: string | null;
  departureStationText: string | null;
  arrivalStation: string | null;
  arrivalStationText: string | null;
  trainName: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  travelDate: string | null;
  routeHint: string | null;
  ticketKind: "destination" | "fare-zone" | "unknown";
  fareZoneText: string | null;
  rawText: string;
};

const normalize = (value: string) => value.normalize("NFKC").replace(/[\s　]+/g, "").trim();
const stationNames = stationNamesByLength().map((name) => ({ raw: name, normalized: normalize(name) }));
const ARROW = /(?:->|→|⇒|➝|➡|▶|►|▸|▷|>|〜|～)/u;
const KNOWN_TRAIN = /^(?:こだま|ひかり|のぞみ|はやぶさ|はやて|やまびこ|なすの|こまち|つばさ|とき|たにがわ|かがやき|はくたか|つるぎ|あさま|みずほ|さくら|KODAMA|HIKARI|NOZOMI)\s*\d{1,4}\s*号?$/iu;

const LABELS = {
  departure: "乗車駅|乗車地|出発駅|発駅|DEPARTURESTATION|DEPARTURE|FROM",
  arrival: "到着駅|下車駅|降車駅|着駅|到着地|目的地|ARRIVALSTATION|ARRIVAL|TO",
  train: "列車名|列車|便名|TRAINNAME|TRAIN|SERVICE",
  departureTime: "発車時刻|出発時刻|発車時間|出発時間|DEPARTURETIME",
  arrivalTime: "到着時刻|到着時間|ARRIVALTIME",
  date: "乗車年月日|乗車日|利用日|TRAVELDATE|DATE",
  route: "経由|路線|経路|ROUTE|VIA",
} as const;

/** Route family only; never infers the individual train's timetable or selects a station. */
export function ticketServiceLines(trainName: string | null): readonly string[] | null {
  return trainName && /^(?:KODAMA|こだま)\s*\d{1,4}\s*号?$/iu.test(trainName.normalize("NFKC"))
    ? ["東海道新幹線", "山陽新幹線"] : null;
}

function fieldValues(lines: string[], labels: string): string[] {
  const re = new RegExp(`^\\s*(?:${labels})\\s*(?:[:：=]\\s*|\\s+)(.*?)\\s*$`, "i");
  return lines.flatMap((line) => {
    const value = line.normalize("NFKC").match(re)?.[1]?.trim();
    return value ? [value] : [];
  });
}

function field(lines: string[], labels: string): string | null {
  return agreed(fieldValues(lines, labels));
}

function isStandaloneLabel(line: string, labels: string): boolean {
  const value = line.normalize("NFKC").replace(/[\s　:：=]/g, "").toUpperCase();
  return new RegExp(`^(?:${labels})$`, "i").test(value);
}

function exactStation(value: string | null): string | null {
  if (!value) return null;
  const candidate = normalize(value)
    .replace(/^(?:駅名|乗車駅|乗車地|出発駅|発駅|到着駅|下車駅|降車駅|着駅|FROM|TO)[:：=]?/i, "")
    .replace(/(?:駅|ステーション)$/u, "");
  const exact = stationNames.find((entry) => entry.normalized === candidate);
  if (exact) return exact.raw;
  for (const entry of stationNames) {
    if (!candidate.startsWith(entry.normalized)) continue;
    const suffix = candidate.slice(entry.normalized.length).replace(/^駅/u, "");
    if (/^(?:\d{1,2}:\d{2}|\d{4}|\d{1,2}時|[（(])/u.test(suffix)) return entry.raw;
  }
  return null;
}

function stationText(value: string | null): string | null {
  if (!value) return null;
  const matched = exactStation(value);
  if (matched) return matched;
  const text = value.normalize("NFKC").trim().replace(/(?:駅|ステーション)$/u, "").trim();
  return text || null;
}

function layoutStationFields(lines: string[]): {
  departure: { station: string | null; text: string | null } | null;
  arrival: { station: string | null; text: string | null } | null;
} {
  const labels: { index: number; key: "departure" | "arrival" }[] = [];
  lines.forEach((line, index) => {
    if (isStandaloneLabel(line, LABELS.departure)) labels.push({ index, key: "departure" });
    else if (isStandaloneLabel(line, LABELS.arrival)) labels.push({ index, key: "arrival" });
  });
  const values = lines.flatMap((line, index) => {
    if (labels.some((label) => label.index === index)) return [];
    if (!line.normalize("NFKC").replace(/\s/g, "").endsWith("駅")) return [];
    return [{ index, text: line.trim(), station: exactStation(line) }];
  });
  if (!labels.length || new Set(labels.map((label) => label.key)).size !== labels.length ||
      labels.length !== values.length || labels.at(-1)!.index >= values[0]!.index) {
    return { departure: null, arrival: null };
  }
  const result = {
    departure: null as { station: string | null; text: string | null } | null,
    arrival: null as { station: string | null; text: string | null } | null,
  };
  labels.forEach((label, i) => {
    result[label.key] = { station: values[i].station, text: stationText(values[i].text) };
  });
  return result;
}

function layoutFieldValues(
  lines: string[],
  groups: { key: string; labels: string }[],
  matches: (line: string) => string | null,
): Map<string, string[]> {
  const labelRows = lines.flatMap((line, index) => {
    const group = groups.find((item) => isStandaloneLabel(line, item.labels));
    return group ? [{ index, key: group.key }] : [];
  });
  const values = lines.flatMap((line, index) => {
    if (groups.some((group) => isStandaloneLabel(line, group.labels))) return [];
    const value = matches(line);
    return value ? [{ index, value }] : [];
  });
  if (!labelRows.length || labelRows.length !== values.length || labelRows.at(-1)!.index >= values[0]!.index) return new Map();
  const fields = new Map<string, string[]>();
  labelRows.forEach((label, i) => fields.set(label.key, [...(fields.get(label.key) ?? []), values[i].value]));
  return fields;
}

/** Keep unknown endpoint text, but never treat ticket prose or amounts as an endpoint. */
function arrowEndpoint(value: string | undefined): string | null {
  if (!value || /円|区間|乗車券|特急券|領収|発車|到着時刻/u.test(value)) return null;
  if (exactStation(value)) return stationText(value);
  const text = value.normalize("NFKC").trim();
  return /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ヶーA-Za-z .'-]{1,32}$/u.test(text)
    ? stationText(text) : null;
}

function arrowStations(lines: string[]): { departure: string; arrival: string }[] {
  return lines.flatMap((line, index) => {
    const parts = line.split(ARROW).map((part) => part.trim());
    if (parts.length !== 2) return [];
    // Only immediate neighbours: one line, two lines, or station / arrow / station.
    const departure = arrowEndpoint(parts[0] || lines[index - 1]);
    const arrival = arrowEndpoint(parts[1] || lines[index + 1]);
    return departure && arrival ? [{ departure, arrival }] : [];
  });
}

function fareZoneFields(lines: string[]): { fares: string[]; origins: string[] } {
  const fares: string[] = [];
  const origins: string[] = [];
  const addOrigin = (value: string, explicit: boolean) => {
    const text = exactStation(value) ? stationText(value) : explicit ? arrowEndpoint(value) : null;
    if (text) origins.push(text);
  };
  lines.forEach((line, index) => {
    const compact = normalize(line);
    const match = compact.match(/(?<!\d)\d{1,5}円区間/u);
    if (!match) return;
    fares.push(match[0]);
    // The origin must touch the fare-zone row, optionally through a から / arrow row.
    const prefix = compact.slice(0, match.index);
    if (prefix) {
      const origin = prefix.replace(/(?:から|->|→|⇒|➝|➡|▶|►|▸|▷|>|〜|～)$/u, "");
      addOrigin(origin, origin !== prefix);
      return;
    }
    let cursor = index - 1;
    const connector = lines[cursor] && /^(?:から|->|→|⇒|➝|➡|▶|►|▸|▷|>|〜|～)$/u.test(normalize(lines[cursor]));
    if (connector) cursor--;
    if (cursor < 0) return;
    const previous = normalize(lines[cursor]).replace(/(?:から|->|→|⇒|➝|➡|▶|►|▸|▷|>|〜|～)$/u, "");
    if (previous.length > 1) {
      addOrigin(previous, !!connector || previous !== normalize(lines[cursor]));
      return;
    }
    // Vertical Japanese names are reconstructed only directly beside a fare-zone marker.
    if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ヶ]$/u.test(previous)) return;
    const characters = [previous];
    cursor--;
    while (cursor >= 0 && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ヶ]$/u.test(normalize(lines[cursor]))) {
      characters.unshift(normalize(lines[cursor--]));
      if (characters.length > 4) return;
    }
    addOrigin(characters.join(""), true);
  });
  return { fares, origins };
}

function unique(values: (string | null | undefined)[]): string[] {
  const result = new Map<string, string>();
  for (const value of values) if (value) result.set(normalize(value), value);
  return [...result.values()];
}

function agreed(values: (string | null | undefined)[]): string | null {
  const candidates = unique(values);
  return candidates.length === 1 ? candidates[0] : null;
}

function validTime(value: string): boolean {
  const match = value.match(/^(\d{1,2}):(\d{2})$/u);
  return !!match && Number(match[1]) < 24 && Number(match[2]) < 60;
}

function agreedTime(values: (string | null | undefined)[]): string | null {
  const times = values.filter((value): value is string => Boolean(value)).map((value) => normalize(value));
  return times.every(validTime) ? agreed(times) : null;
}

function roleTimes(lines: string[], role: "発" | "着"): string[] {
  return unique(lines.flatMap((line) => {
    const value = line.normalize("NFKC").match(new RegExp(`^(\\d{1,2}:\\d{2})\\s*${role}$`, "u"))?.[1];
    return value ? [value] : [];
  }));
}

function monthDay(lines: string[]): string | null {
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const dates = unique(lines.flatMap((line) => {
    const match = line.normalize("NFKC").match(/^([A-Z]{3})\.?\s*(\d{1,2})$/iu);
    if (!match) return [];
    const month = months.indexOf(match[1].toUpperCase()) + 1;
    const day = Number(match[2]);
    const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return month && day > 0 && day <= days[month - 1] ? [`${month}月${day}日（年不明）`] : [];
  }));
  return dates.length === 1 ? dates[0] : null;
}

/**
 * Parse only explicit ticket labels or a bounded origin-to-destination arrow.
 * A standalone exact station name remains a manual candidate, never a selection.
 */
export function applyOcrText(raw: string): OcrMatch {
  // Keep blank rows for adjacency checks; distant OCR station names are never joined.
  const layoutLines = raw.split(/\r?\n/u).map((line) => line.trim());
  const lines = layoutLines.filter(Boolean);
  const stationLayout = layoutStationFields(lines);
  const arrows = arrowStations(layoutLines);
  const fare = fareZoneFields(layoutLines);
  const departures = unique([
    ...fieldValues(lines, LABELS.departure).map(stationText),
    stationLayout.departure?.text,
    ...arrows.map((route) => route.departure),
    ...fare.origins,
  ]);
  const arrivals = unique([
    ...fieldValues(lines, LABELS.arrival).map(stationText),
    stationLayout.arrival?.text,
    ...arrows.map((route) => route.arrival),
  ]);
  const conflict = departures.length > 1 || arrivals.length > 1;
  const departureStationText = conflict ? null : departures[0] ?? null;
  // A fare-zone ticket has no station destination, even when the OCR includes other names.
  const arrivalStationText = conflict || fare.fares.length ? null : arrivals[0] ?? null;
  const departureStation = exactStation(departureStationText);
  const arrivalStation = exactStation(arrivalStationText);

  const timeFields = layoutFieldValues(lines, [
    { key: "departureTime", labels: LABELS.departureTime },
    { key: "arrivalTime", labels: LABELS.arrivalTime },
  ], (line) => line.normalize("NFKC").match(/\b\d{1,2}:\d{2}\b/u)?.[0] ?? null);
  const dateFields = layoutFieldValues(lines, [{ key: "travelDate", labels: LABELS.date }], (line) =>
    line.normalize("NFKC").match(/(?:\d{4}[./年-]\s*\d{1,2}[./月-]\s*\d{1,2}日?|\d{1,2}月\s*\d{1,2}日)/u)?.[0] ?? null,
  );
  const trainFields = layoutFieldValues(lines, [{ key: "trainName", labels: LABELS.train }], (line) =>
    /号(?!車)|\bNo\.?\s*\d+/iu.test(line) ? line.normalize("NFKC").trim() : null,
  );
  const services = unique(lines.filter((line) => KNOWN_TRAIN.test(line.normalize("NFKC"))).map((line) => line.normalize("NFKC")));
  const trainName = agreed([...fieldValues(lines, LABELS.train), ...(trainFields.get("trainName") ?? []), ...services]);
  const departureTime = agreedTime([...fieldValues(lines, LABELS.departureTime), ...(timeFields.get("departureTime") ?? []), ...roleTimes(lines, "発")]);
  const arrivalTime = agreedTime([...fieldValues(lines, LABELS.arrivalTime), ...(timeFields.get("arrivalTime") ?? []), ...roleTimes(lines, "着")]);
  const trainContext = (trainName && KNOWN_TRAIN.test(trainName)) ||
    (departureTime && validTime(departureTime)) || (arrivalTime && validTime(arrivalTime));
  const travelDate = agreed([...fieldValues(lines, LABELS.date), ...(dateFields.get("travelDate") ?? []), trainContext ? monthDay(lines) : null]);
  const routeHint = field(lines, LABELS.route);
  const onlyStation = lines.length === 1 ? exactStation(lines[0]) : null;
  const unknownOrigin = departureStationText !== null && departureStation === null;
  const query = conflict || fare.fares.length || unknownOrigin ? "" : arrivalStation ?? onlyStation ?? "";
  const fares = unique(fare.fares);
  return {
    query,
    selected: null,
    departureStation,
    departureStationText,
    arrivalStation,
    arrivalStationText,
    trainName,
    departureTime,
    arrivalTime,
    travelDate,
    routeHint,
    ticketKind: fare.fares.length ? "fare-zone" : arrivalStationText ? "destination" : "unknown",
    fareZoneText: fares.length === 1 ? fares[0] : null,
    rawText: raw,
  };
}
