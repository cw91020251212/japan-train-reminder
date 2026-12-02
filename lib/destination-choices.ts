import { CATALOG, searchStationsExact, stationNamesByLength } from "./catalog";

export type DestinationChoices = {
  common: string[];
  other: string[];
  selected: string | null;
};

const OTHER_LIMIT = 40;

/**
 * Lists unique destination names on the origin's catalog paths, with optional
 * name-filtered alternatives. Shared path data is only a station-choice aid;
 * it does not establish train service or stopping patterns.
 */
export function getDestinationChoices(
  origin: string,
  search: string,
  showOther: boolean,
  destination: string,
): DestinationChoices {
  const query = search.trim();
  const originRows = searchStationsExact(origin);
  const pathIds = new Set(originRows.flatMap((row) => row.pathId ? [row.pathId] : []));
  const commonNames = new Set(
    CATALOG
      .filter((row) => row.pathId && pathIds.has(row.pathId) && row.name !== origin)
      .map((row) => row.name),
  );
  const matches = (name: string) => !query || name.includes(query);
  const common = [...commonNames].filter(matches).sort((a, b) => a.localeCompare(b, "ja"));
  const other = showOther && query
    ? stationNamesByLength()
        .filter((name) => name !== origin && !commonNames.has(name) && matches(name))
        .sort((a, b) => a.localeCompare(b, "ja"))
        .slice(0, OTHER_LIMIT)
    : [];
  const knownDestination = destination && CATALOG.some((row) => row.name === destination) ? destination : null;
  return { common, other, selected: knownDestination };
}
