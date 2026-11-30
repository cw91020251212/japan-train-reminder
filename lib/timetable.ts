import table from "../data/timetable-gaps.json";

export type PublishedTimetable = {
  pathId: string;
  company: string;
  line: string;
  gaps: number[];
  license: string;
  page: string;
  feed: string;
};

type TableFile = {
  kind: "timetable";
  live: false;
  source: string;
  sourceUrl: string;
  retrieved: string;
  note: string;
  lines: PublishedTimetable[];
};

const file = table as TableFile;
const byPath = new Map(file.lines.map((line) => [line.pathId, line]));

export const TIMETABLE_SOURCE = file.source;
export const TIMETABLE_SOURCE_URL = file.sourceUrl;
export const TIMETABLE_NOTE = "時刻表，不是列車現在位置。";
export const ESTIMATE_NOTE = "沒有公開時刻表。站間估計，不是列車現在位置。";

/** Published static stop-to-stop times. Null when this path has no timetable. No coordinates. */
export function publishedTimetable(pathId: string | null): PublishedTimetable | null {
  if (!pathId) return null;
  return byPath.get(pathId) ?? null;
}

export function publishedGapSeconds(pathId: string, stationCount: number): number[] | null {
  const line = publishedTimetable(pathId);
  if (!line || line.gaps.length !== stationCount - 1) return null;
  return line.gaps;
}
