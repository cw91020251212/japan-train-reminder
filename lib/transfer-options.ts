import { lineFor, stationsOnPath, startMode, type CatalogStation } from "./catalog";
import { distanceM } from "./geo";

export type SharedTransferOption = {
  /** Station on the line the user is riding now. */
  station: CatalogStation;
  /** Destination row on the next line; already the user's chosen destination. */
  next: CatalogStation;
  company: string;
  line: string;
  distanceM: number;
  /** False when the transfer is too close to the line start to alert two stops before. */
  alertable: boolean;
};

/**
 * Find stations where the current line and the destination line meet.
 *
 * This is deliberately a list, not a guess: the same pair of lines can meet at
 * several stations, and which one is ahead depends on the train direction.
 * The user taps the one their train will reach.
 */
export function sharedTransferOptions(
  riding: CatalogStation | null,
  destination: CatalogStation | null,
  maxWalkM = 800,
): SharedTransferOption[] {
  if (!riding?.pathId || !destination?.pathId || riding.pathId === destination.pathId) return [];
  const destinationRows = stationsOnPath(destination.pathId);
  if (!destinationRows.length) return [];
  const options: SharedTransferOption[] = [];
  for (const station of stationsOnPath(riding.pathId)) {
    if (station.name === destination.name || !station.pathId) continue;
    const matches = destinationRows.filter((row) => {
      if (row.name !== station.name) return false;
      const a = lineFor(station.pathId!)?.stations[station.lineIndex ?? -1];
      const b = lineFor(row.pathId!)?.stations[row.lineIndex ?? -1];
      return !!a && !!b && distanceM(a, b) <= maxWalkM;
    });
    if (!matches.length) continue;
    options.push({
      station,
      next: destination,
      company: station.company,
      line: station.line,
      distanceM: 0,
      alertable: startMode(station) !== "blocked",
    });
  }
  return options;
}
