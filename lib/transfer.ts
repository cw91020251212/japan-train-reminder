import type { CatalogStation } from "./catalog";

export type TransferPlan =
  | { kind: "need-riding" }
  | { kind: "direct"; target: CatalogStation }
  | { kind: "need-transfer" }
  | { kind: "to-transfer"; target: CatalogStation }
  | { kind: "need-next" }
  | { kind: "need-second-line" }
  | { kind: "need-second-transfer" }
  | { kind: "to-second-transfer"; target: CatalogStation }
  | { kind: "need-final" }
  | { kind: "to-destination"; target: CatalogStation };

export function sameLine(a: { company: string; line: string }, b: { company: string; line: string }): boolean {
  return a.company === b.company && a.line === b.line;
}

function samePath(a: CatalogStation, b: CatalogStation): boolean {
  return a.pathId !== null && a.pathId === b.pathId;
}

/** The transfer station has to be on the path the user said they are riding. */
export function onRidingPath(station: CatalogStation, riding: CatalogStation): boolean {
  return station.pathId !== null && station.pathId === riding.pathId && sameLine(station, riding);
}

/**
 * Up to two transfers, both chosen by the user. Each transfer station has to
 * sit on the path they say they are riding. After the second change, the next
 * pick is the destination name on the last line. There is no third transfer
 * and no automatic routing.
 */
export function planTransfer(input: {
  destination: CatalogStation;
  riding: CatalogStation | null;
  transfer: CatalogStation | null;
  changed: boolean;
  next: CatalogStation | null;
  second?: boolean;
  secondRiding?: CatalogStation | null;
  secondTransfer?: CatalogStation | null;
  changedAgain?: boolean;
}): TransferPlan {
  if (!input.riding) return { kind: "need-riding" };
  if (!input.changed && sameLine(input.destination, input.riding) && samePath(input.destination, input.riding)) {
    return { kind: "direct", target: input.destination };
  }
  if (!input.changed) {
    if (!input.transfer || !onRidingPath(input.transfer, input.riding)) return { kind: "need-transfer" };
    return { kind: "to-transfer", target: input.transfer };
  }
  if (!input.second) {
    if (!input.next || input.next.name !== input.destination.name || input.next.pathId === null) return { kind: "need-next" };
    return { kind: "to-destination", target: input.next };
  }
  if (!input.changedAgain) {
    if (!input.secondRiding) return { kind: "need-second-line" };
    if (!input.secondTransfer || !onRidingPath(input.secondTransfer, input.secondRiding)) {
      return { kind: "need-second-transfer" };
    }
    return { kind: "to-second-transfer", target: input.secondTransfer };
  }
  if (!input.next || input.next.name !== input.destination.name || input.next.pathId === null) return { kind: "need-final" };
  return { kind: "to-destination", target: input.next };
}
