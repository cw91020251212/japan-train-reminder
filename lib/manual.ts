import type { CatalogStation } from "./catalog";
import type { GradeReason } from "./grade";

export const MANUAL_NOTE = "這趟不用定位。點你現在的站，提前 2 站才響。";

export function isManualReason(reason: GradeReason): boolean {
  return reason === "subway" || reason === "tunnel";
}

export function manualStations(catalog: CatalogStation[], station: CatalogStation, allowAnyReason = false): CatalogStation[] {
  if ((!allowAnyReason && !isManualReason(station.reason)) || station.lineIndex === null) return [];
  const pathKey = station.id.split(":")[0];
  return catalog
    .filter(
      (row) =>
        row.id.startsWith(`${pathKey}:`) &&
        row.company === station.company &&
        row.line === station.line &&
        row.lineIndex !== null,
    )
    .sort((a, b) => (a.lineIndex ?? 0) - (b.lineIndex ?? 0));
}

export function canManualDestination(index: number, count: number, lead = 2): boolean {
  return index - lead >= 0 || index + lead < count;
}

export function tapManual(input: {
  formalLatched: boolean;
  arrived: boolean;
  tapped: number;
  destination: number;
  count: number;
  lead: number;
  names: string[];
}): {
  here: number;
  formalLatched: boolean;
  arrived: boolean;
  formal: boolean;
  arrivedNow: boolean;
  text: string | null;
} {
  if (input.arrived) {
    return {
      here: input.tapped,
      formalLatched: input.formalLatched,
      arrived: true,
      formal: false,
      arrivedNow: false,
      text: null,
    };
  }
  if (input.tapped === input.destination) {
    return {
      here: input.tapped,
      formalLatched: input.formalLatched,
      arrived: true,
      formal: false,
      arrivedNow: true,
      text: `進入${input.names[input.tapped]}。行程結束。`,
    };
  }
  const towardHigher = input.tapped < input.destination;
  const trigger = towardHigher ? input.destination - input.lead : input.destination + input.lead;
  const triggerOk = towardHigher ? trigger >= 0 : trigger < input.count;
  if (triggerOk && input.tapped === trigger && !input.formalLatched) {
    const ahead = towardHigher
      ? input.names.slice(input.tapped + 1, input.destination + 1)
      : [...input.names.slice(input.destination, input.tapped)].reverse();
    return {
      here: input.tapped,
      formalLatched: true,
      arrived: false,
      formal: true,
      arrivedNow: false,
      text: `進入${input.names[input.tapped]}。目的地${input.names[input.destination]}還有 ${input.lead} 站：${ahead.join("、")}。`,
    };
  }
  return {
    here: input.tapped,
    formalLatched: input.formalLatched,
    arrived: false,
    formal: false,
    arrivedNow: false,
    text: null,
  };
}

export function manualNext(here: number | null, destination: number, names: string[]): string | null {
  if (here === null || here === destination) return null;
  const next = here < destination ? here + 1 : here - 1;
  return names[next] ?? null;
}
