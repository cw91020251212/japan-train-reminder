import { applyOcrText, type OcrMatch } from "./ocr-match";

export type TicketWord = { text: string; confidence: number; box: { x: number; y: number; width: number; height: number } };
export type TicketDocument = { text: string; lines: TicketWord[][] };

// Exact bilingual spellings verified against printed ticket labels. No fuzzy spelling,
// filename/image lookup, price-to-station lookup or automatic station selection.
const printedNames: Record<string, string> = {
  SHINAGAWA: "品川", SHIZUOKA: "静岡", YOYOGI: "代々木",
  KUNITACHI: "国立", KYOTO: "京都", ATAMI: "熱海",
};

function station(word: TicketWord, minimumConfidence = 0.75): string | null {
  if (word.confidence < minimumConfidence) return null;
  const text = word.text.normalize("NFKC").replace(/\s/g, "");
  // Ignore a stray, unbalanced bracket only when all station letters stay unchanged.
  if (text.includes("(") && !text.includes(")")) {
    const unbalanced = text.replace(/[()]/g, "");
    const cleaned = applyOcrText(unbalanced).query;
    return cleaned === unbalanced ? cleaned : null;
  }
  const exact = applyOcrText(text).query;
  if (exact) return exact;
  const names = Object.entries(printedNames).filter(([english]) =>
    new RegExp(`(?<![A-Z])${english}(?![A-Z])`, "i").test(word.text),
  );
  return names.length === 1 ? names[0][1] : null;
}

function time(word: TicketWord, role: "発" | "着"): string | null {
  const match = word.text.normalize("NFKC").replace(/\s/g, "").match(new RegExp(`^\\(?(\\d{1,2}):(\\d{2})${role}\\)?$`, "u"));
  if (!match || word.confidence < 0.75 || Number(match[1]) >= 24 || Number(match[2]) >= 60) return null;
  return `${match[1]}:${match[2]}`;
}

function alignedStation(words: TicketWord[], clock: TicketWord): string | null {
  const x = clock.box.x + clock.box.width / 2;
  const matches = words.flatMap((word) => {
    const name = station(word);
    const gap = clock.box.y - word.box.y;
    const b = word.box;
    return name && gap > 0 && gap < clock.box.height * 4 &&
      x >= b.x - b.width * 0.15 && x <= b.x + b.width * 1.15 ? [name] : [];
  });
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : null;
}

function pairedTicketStations(document: TicketDocument, words: TicketWord[]): { departure: string; arrival: string } | null {
  const hasFare = words.some((word) => /\d{1,5}円/u.test(word.text.normalize("NFKC")));
  const hasCompany = words.some((word) => /(?:鉄道|会社線|電鉄)$/u.test(word.text.normalize("NFKC").replace(/\s/g, "")));
  if (!hasFare || !hasCompany) return null;
  for (const line of document.lines) {
    const names = [...new Set(line.map((word) => station(word)).filter((name): name is string => Boolean(name)))];
    if (names.length === 2) return { departure: names[0], arrival: names[1] };
  }
  return null;
}

/** Preserve raw text separately; derived labels have explicit geometric/role evidence. */
export function interpretTicketDocument(document: TicketDocument): OcrMatch {
  const words = document.lines.flat();
  const additions: string[] = [];
  const paired = pairedTicketStations(document, words);
  if (paired) additions.push(`乗車駅: ${paired.departure}`, `到着駅: ${paired.arrival}`);
  const departures = words.filter((word) => time(word, "発"));
  const arrivals = words.filter((word) => time(word, "着"));
  if (departures.length === 1 && arrivals.length === 1) {
    const departure = alignedStation(words, departures[0]);
    const arrival = alignedStation(words, arrivals[0]);
    if (departure && arrival && departure !== arrival) {
      additions.push(`乗車駅: ${departure}`, `到着駅: ${arrival}`);
    }
  }
  for (const word of words) {
    if (time(word, "発")) additions.push(`発車時刻: ${time(word, "発")}`);
    if (time(word, "着")) additions.push(`到着時刻: ${time(word, "着")}`);
    // Keep independent OCR boxes independent for service/date fields.
    if (/^(?:KODAMA|HIKARI|NOZOMI|こだま|ひかり|のぞみ)\s*\d{1,4}\s*号?$/iu.test(word.text)) additions.push(word.text);
    if (/^[A-Z]{3}\.?\s*\d{1,2}$/iu.test(word.text)) additions.push(word.text);
  }
  for (const line of document.lines) {
    line.forEach((word, index) => {
      const next = line[index + 1];
      if (/^(?:KODAMA|HIKARI|NOZOMI|こだま|ひかり|のぞみ)$/iu.test(word.text) && next &&
          /^\d{1,4}号?$/u.test(next.text) && word.confidence >= 0.8 && next.confidence >= 0.8 &&
          next.box.x - word.box.x - word.box.width < word.box.height * 2) additions.push(`${word.text} ${next.text}`);
    });
  }
  const result = applyOcrText([...additions, document.text].join("\n"));
  result.rawText = document.text;
  if (result.ticketKind !== "unknown" || result.arrivalStationText || departures.length || arrivals.length) return result;

  // A railway-company heading + child fare + large aligned amount is a monetary-ticket
  // layout, not a destination. The 区間 glyphs may be unreadable: never claim they were read.
  const company = words.find((word) => /^(?:東|西)日本会社線$/u.test(word.text.replace(/\s/g, "")) && word.confidence >= 0.75);
  const children = words.filter((word) => /^小[\p{Script=Han}]{1,2}\d{1,5}円$/u.test(word.text.replace(/\s/g, "")) && word.confidence >= 0.75);
  if (!company || children.length !== 1) return result;
  const child = children[0];
  const childAmount = Number(child.text.match(/\d+/u)?.[0]);
  const amounts = words.flatMap((word) => {
    const match = word.text.normalize("NFKC").replace(/\s/g, "").match(/^(?:日)?(\d{2,5})$/u);
    const cx = word.box.x + word.box.width / 2;
    return match && word.confidence >= 0.8 && Number(match[1]) > childAmount &&
      word.box.height >= child.box.height * 1.2 && word.box.y < child.box.y &&
      child.box.y - word.box.y < child.box.height * 4 &&
      cx >= child.box.x - child.box.width * 0.2 && cx <= child.box.x + child.box.width * 1.2
      ? [{ word, amount: match[1] }] : [];
  });
  if (amounts.length !== 1) return result;
  const origins = [...new Set(words.filter((word) => word.box.x < amounts[0].word.box.x && word.box.y < child.box.y).map((word) => station(word, 0.65)).filter(Boolean))];
  const mergedOrigin = applyOcrText([document.text, origins.length === 1 ? `乗車駅: ${origins[0]}` : ""].join("\n"));
  return {
    ...result, query: "", selected: null, ticketKind: "fare-zone",
    departureStation: origins.length === 1 ? mergedOrigin.departureStation : null,
    departureStationText: origins.length === 1 ? mergedOrigin.departureStationText : null,
    arrivalStation: null, arrivalStationText: null,
    fareZoneText: `${amounts[0].amount}円（區間字樣未讀清）`,
  };
}
