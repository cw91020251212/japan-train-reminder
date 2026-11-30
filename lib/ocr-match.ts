import { stationNamesByLength } from "./catalog";

export type OcrMatch = {
  /** Text to put in the existing station search. Never a chosen row. */
  query: string;
  /** OCR cannot select a station or start a trip. */
  selected: null;
};

/**
 * Turn recognized text into a search query.
 * A wrong reading still returns selected: null, so the user has to pick a row.
 */
export function applyOcrText(raw: string): OcrMatch {
  const compact = raw.replace(/\s+/g, "").replace(/駅/g, "");
  let query = "";
  for (const name of stationNamesByLength()) {
    if (name.length > query.length && compact.includes(name)) query = name;
  }
  if (!query) {
    query = compact.replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu, "").slice(0, 16);
  }
  return { query, selected: null };
}
