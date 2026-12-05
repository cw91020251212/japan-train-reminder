const KNOWN_LINE_COLORS: Array<[RegExp, string]> = [
  [/山手/, "#7ab929"],
  [/中央線|中央本線/, "#f15a24"],
  [/丸ノ内/, "#d7193f"],
  [/御堂筋/, "#d7193f"],
  [/大阪環状/, "#e87511"],
  [/東西線/, "#e87511"],
  [/烏丸/, "#009b4d"],
  [/銀座/, "#e87511"],
  [/浅草/, "#e60012"],
  [/大江戸/, "#b6008d"],
  [/半蔵門/, "#8fc31f"],
  [/南北/, "#00a7db"],
  [/千日前/, "#e5171f"],
  [/谷町/, "#7f1184"],
  [/四つ橋/, "#00a0e9"],
  [/堺筋/, "#b8860b"],
  [/阪急/, "#800000"],
  [/阪神/, "#0068b7"],
  [/近鉄/, "#d70029"],
  [/名鉄/, "#e60012"],
  [/南海/, "#008000"],
  [/京成/, "#0057a8"],
  [/京急/, "#e60012"],
  [/小田急/, "#0f6fbd"],
  [/西武/, "#00a0e9"],
  [/東武/, "#005bac"],
];

const FALLBACK_COLORS = ["#b45309", "#0f766e", "#1d4ed8", "#b91c1c", "#6d28d9", "#0369a1", "#a16207", "#047857"];

/** Pick a stable, readable line colour. The data has no official colours. */
export function autoRouteLineColor(company: string, line: string, legIndex = 0): string {
  const text = `${company} ${line}`;
  for (const [pattern, color] of KNOWN_LINE_COLORS) {
    if (pattern.test(text)) return color;
  }
  let hash = legIndex + 7;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}
