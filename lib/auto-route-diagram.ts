import type { AutoTransferRoute, AutoTransferLink } from "./auto-transfer";

export const AUTO_ROUTE_ROW_H = 38;
export const AUTO_ROUTE_TOP = 22;
export const AUTO_ROUTE_TRANSFER_GAP = 58;

export type AutoRoutePointKind = "origin" | "station" | "transfer" | "destination";

export type AutoRoutePoint = {
  key: string;
  id: string;
  name: string;
  company: string;
  line: string;
  /** Colour of the leg that owns this row. */
  color: string;
  legIndex: number;
  kind: AutoRoutePointKind;
  /** Vertical centre of the row in the diagram canvas. */
  top: number;
  transfer?: AutoTransferLink;
};

export type AutoRouteLeg = {
  legIndex: number;
  originId: string;
  startIndex: number;
  endIndex: number;
  startTop: number;
  endTop: number;
  color: string;
  company: string;
  line: string;
  label: string;
};

export type AutoRouteDiagramData = {
  points: AutoRoutePoint[];
  legs: AutoRouteLeg[];
  contentHeight: number;
};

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

function pointKey(stationId: string, legIndex: number, index: number): string {
  return `${stationId}:${legIndex}:${index}`;
}

function pushPoint(points: AutoRoutePoint[], point: Omit<AutoRoutePoint, "top">) {
  const previous = points[points.length - 1];
  const gap = !previous
    ? 0
    : point.kind === "transfer" || previous.kind === "transfer" || point.transfer || previous.transfer
      ? AUTO_ROUTE_TRANSFER_GAP
      : AUTO_ROUTE_ROW_H;
  points.push({ ...point, top: previous ? previous.top + gap : AUTO_ROUTE_TOP });
}

/**
 * Turn an AutoTransferRoute into a vertical, all-stations diagram.
 * A same-station transfer shares one row; a different-station transfer adds
 * the boarding station as a transfer row and leaves a walking connector.
 */
export function buildAutoRouteDiagram(route: AutoTransferRoute): AutoRouteDiagramData {
  const points: AutoRoutePoint[] = [];
  const legs: AutoRouteLeg[] = [];

  const firstLeg = route.legs[0];
  if (firstLeg && firstLeg.option.origin.id !== route.origin.id) {
    pushPoint(points, {
      key: pointKey(route.origin.id, 0, 0),
      id: route.origin.id,
      name: route.origin.name,
      company: route.origin.company,
      line: route.origin.line,
      color: autoRouteLineColor(firstLeg.option.origin.company, firstLeg.option.origin.line, 0),
      legIndex: 0,
      kind: "origin",
    });
  }

  for (let legIndex = 0; legIndex < route.legs.length; legIndex += 1) {
    const leg = route.legs[legIndex];
    const color = autoRouteLineColor(leg.option.origin.company, leg.option.origin.line, legIndex);
    let startIndex = points.length;

    const previousPoint = points[points.length - 1];
    const link = route.transfers.find((candidate) =>
      candidate.to.id === leg.option.origin.id
      && (previousPoint
        ? candidate.from.id === previousPoint.id
          || (candidate.sameName && candidate.from.name === previousPoint.name)
        : false));
    const sharesTransferRow = Boolean(link && previousPoint && (link.sameName || link.from.id === link.to.id));
    if (link && !sharesTransferRow) {
      pushPoint(points, {
        key: pointKey(link.to.id, legIndex, points.length),
        id: link.to.id,
        name: link.to.name,
        company: link.to.company,
        line: link.to.line,
        color,
        legIndex,
        kind: "transfer",
        transfer: link,
      });
      startIndex = points.length - 1;
    } else if (link) {
      if (previousPoint) {
        previousPoint.kind = "transfer";
        previousPoint.transfer = link;
        previousPoint.color = color;
        previousPoint.legIndex = legIndex;
        startIndex = points.length - 1;
      }
    }

    leg.rows.forEach((row, rowIndex) => {
      const previous = points[points.length - 1];
      if (previous && (previous.id === row.id
        || (sharesTransferRow && rowIndex === 0 && previous.name === row.name))) {
        if (legIndex === route.legs.length - 1 && rowIndex === leg.rows.length - 1) {
          previous.kind = "destination";
        }
        return;
      }
      const transferLink = route.transfers.find((candidate) =>
        candidate.sameName
        && candidate.from.name === row.name
        && candidate.to.name === row.name
        && rowIndex === leg.rows.length - 1);
      const isFinalWalk = Boolean(transferLink && !route.legs.some((other, otherIndex) =>
        otherIndex > legIndex && other.option.origin.id === transferLink.to.id));
      const kind: AutoRoutePointKind = transferLink
        ? isFinalWalk
          ? "destination"
          : "transfer"
        : legIndex === 0 && rowIndex === 0
          ? "origin"
          : legIndex === route.legs.length - 1 && rowIndex === leg.rows.length - 1
            ? "destination"
            : "station";
      pushPoint(points, {
        key: pointKey(row.id, legIndex, points.length),
        id: row.id,
        name: row.name,
        company: row.company,
        line: row.line,
        color,
        legIndex,
        kind,
        ...(transferLink ? { transfer: transferLink } : {}),
      });
    });

    const endIndex = Math.max(startIndex, points.length - 1);
    legs.push({
      legIndex,
      originId: leg.option.origin.id,
      startIndex,
      endIndex,
      startTop: points[startIndex]?.top ?? AUTO_ROUTE_TOP,
      endTop: points[endIndex]?.top ?? AUTO_ROUTE_TOP,
      color,
      company: leg.option.origin.company,
      line: leg.option.origin.line,
      label: leg.option.origin.line,
    });
  }

  const lastLink = route.transfers[route.transfers.length - 1];
  const lastLeg = route.legs[route.legs.length - 1];
  if (lastLink && lastLeg
    && !lastLink.sameName
    && lastLink.from.id === lastLeg.option.destination.id) {
    pushPoint(points, {
      key: pointKey(lastLink.to.id, route.legs.length - 1, points.length),
      id: lastLink.to.id,
      name: lastLink.to.name,
      company: lastLink.to.company,
      line: lastLink.to.line,
      color: autoRouteLineColor(lastLink.to.company, lastLink.to.line, route.legs.length - 1),
      legIndex: route.legs.length - 1,
      kind: "destination",
      transfer: lastLink,
    });
  }

  return {
    points,
    legs,
    contentHeight: Math.max(AUTO_ROUTE_TOP * 2, (points[points.length - 1]?.top ?? 0) + 34),
  };
}
