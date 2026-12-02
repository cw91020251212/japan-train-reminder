export const HK_MTR_SOURCE = "https://opendata.mtr.com.hk/data/mtr_lines_and_stations.csv";

export type HkLine = {
  id: string;
  code: string;
  name: string;
  stations: readonly string[];
};

// Station order and route variants mirror the publicly available Hong Kong interface.
export const HK_LINES: readonly HkLine[] = [
  { id: "AEL-DT", code: "AEL", name: "機場快綫", stations: ["博覽館", "機場", "青衣", "九龍", "香港"] },
  { id: "DRL-DT", code: "DRL", name: "迪士尼綫", stations: ["欣澳", "迪士尼"] },
  { id: "EAL-DT", code: "EAL", name: "東鐵綫（羅湖）", stations: ["羅湖", "上水", "粉嶺", "太和", "大埔墟", "大學", "火炭", "沙田", "大圍", "九龍塘", "旺角東", "紅磡", "會展", "金鐘"] },
  { id: "EAL-LMC-DT", code: "EAL", name: "東鐵綫（落馬洲）", stations: ["落馬洲", "上水", "粉嶺", "太和", "大埔墟", "大學", "火炭", "沙田", "大圍", "九龍塘", "旺角東", "紅磡", "會展", "金鐘"] },
  { id: "ISL-DT", code: "ISL", name: "港島綫", stations: ["柴灣", "杏花邨", "筲箕灣", "西灣河", "太古", "鰂魚涌", "北角", "炮台山", "天后", "銅鑼灣", "灣仔", "金鐘", "中環", "上環", "西營盤", "香港大學", "堅尼地城"] },
  { id: "KTL-DT", code: "KTL", name: "觀塘綫", stations: ["調景嶺", "油塘", "藍田", "觀塘", "牛頭角", "九龍灣", "彩虹", "鑽石山", "黃大仙", "樂富", "九龍塘", "石硤尾", "太子", "旺角", "油麻地", "何文田", "黃埔"] },
  { id: "TML-DT", code: "TML", name: "屯馬綫", stations: ["屯門", "兆康", "天水圍", "朗屏", "元朗", "錦上路", "荃灣西", "美孚", "南昌", "柯士甸", "尖東", "紅磡", "何文田", "土瓜灣", "宋皇臺", "啟德", "鑽石山", "顯徑", "大圍", "車公廟", "沙田圍", "第一城", "石門", "大水坑", "恆安", "馬鞍山", "烏溪沙"] },
  { id: "TCL-DT", code: "TCL", name: "東涌綫", stations: ["東涌", "欣澳", "青衣", "茘景", "南昌", "奧運", "九龍", "香港"] },
  { id: "TKL-DT", code: "TKL", name: "將軍澳綫（寶琳）", stations: ["寶琳", "坑口", "將軍澳", "調景嶺", "油塘", "鰂魚涌", "北角"] },
  { id: "TKL-TKS-DT", code: "TKL", name: "將軍澳綫（康城）", stations: ["康城", "將軍澳", "調景嶺"] },
  { id: "TWL-DT", code: "TWL", name: "荃灣綫", stations: ["荃灣", "大窩口", "葵興", "葵芳", "茘景", "美孚", "茘枝角", "長沙灣", "深水埗", "太子", "旺角", "油麻地", "佐敦", "尖沙咀", "金鐘", "中環"] },
  { id: "SIL-DT", code: "SIL", name: "南港島綫", stations: ["海怡半島", "利東", "黃竹坑", "海洋公園", "金鐘"] },
];

export type HkStop = {
  id: string;
  name: string;
  lineId: string;
  lineName: string;
  lineCode: string;
  index: number;
};

export type HkLeg = {
  line: HkLine;
  stops: HkStop[];
  role: "transfer" | "destination";
};

export function stopsOnLine(line: HkLine): HkStop[] {
  return line.stations.map((name, index) => ({
    id: `${line.id}:${index}`,
    name,
    lineId: line.id,
    lineName: line.name,
    lineCode: line.code,
    index,
  }));
}

export function getHkStop(lineId: string, index: number): HkStop | null {
  const line = HK_LINES.find((item) => item.id === lineId);
  const name = line?.stations[index];
  return line && name !== undefined ? stopsOnLine(line)[index] : null;
}

function nearestStop(line: HkLine, name: string, referenceIndex: number): HkStop | null {
  const indexes = line.stations.flatMap((station, index) => station === name ? [index] : []);
  const index = indexes.sort((a, b) => Math.abs(a - referenceIndex) - Math.abs(b - referenceIndex))[0];
  return index === undefined ? null : stopsOnLine(line)[index];
}

function pathBetween(line: HkLine, from: HkStop, to: HkStop): HkStop[] {
  const all = stopsOnLine(line);
  const direction = to.index >= from.index ? 1 : -1;
  const path: HkStop[] = [];
  for (let index = from.index; ; index += direction) {
    path.push(all[index]);
    if (index === to.index) break;
  }
  return path;
}

function distanceBetween(a: HkStop, b: HkStop): number {
  return Math.abs(a.index - b.index);
}

function bestBefore(candidate: Candidate, current: Candidate | null): boolean {
  return !current || candidate.cost < current.cost ||
    (candidate.cost === current.cost && (candidate.first < current.first ||
      (candidate.first === current.first && candidate.alight.index < current.alight.index)));
}

type Candidate = {
  cost: number;
  first: number;
  alight: HkStop;
  board: HkStop;
  secondAlight?: HkStop;
  secondBoard?: HkStop;
};

/** Plans the fewest-station path using at most two transfers, as in the live HK interface. */
export function planHkRoute(from: HkStop, destination: HkStop): HkLeg[] | null {
  const fromLine = HK_LINES.find((line) => line.id === from.lineId);
  const destinationLine = HK_LINES.find((line) => line.id === destination.lineId);
  if (!fromLine || !destinationLine) return null;
  if (fromLine.stations[from.index] !== from.name || destinationLine.stations[destination.index] !== destination.name) return null;
  if (from.lineId === destination.lineId) {
    return [{ line: fromLine, stops: pathBetween(fromLine, from, destination), role: "destination" }];
  }

  const connected = (first: HkLine, second: HkLine) =>
    [...new Set(first.stations.filter((name) => second.stations.includes(name)))];

  let oneTransfer: Candidate | null = null;
  for (const transferName of connected(fromLine, destinationLine)) {
    const alight = nearestStop(fromLine, transferName, from.index);
    const board = nearestStop(destinationLine, transferName, destination.index);
    if (!alight || !board) continue;
    const first = distanceBetween(from, alight);
    const candidate = { cost: first + distanceBetween(board, destination), first, alight, board };
    if (bestBefore(candidate, oneTransfer)) oneTransfer = candidate;
  }

  let twoTransfers: Candidate | null = null;
  for (const middleLine of HK_LINES) {
    if (middleLine.id === fromLine.id || middleLine.id === destinationLine.id) continue;
    if (!connected(fromLine, middleLine).length || !connected(middleLine, destinationLine).length) continue;
    for (const firstName of connected(fromLine, middleLine)) {
      const firstAlight = nearestStop(fromLine, firstName, from.index);
      const firstBoard = nearestStop(middleLine, firstName, 0);
      if (!firstAlight || !firstBoard) continue;
      for (const secondName of connected(middleLine, destinationLine)) {
        if (secondName === firstName) continue;
        const secondAlight = nearestStop(middleLine, secondName, firstBoard.index);
        const secondBoard = nearestStop(destinationLine, secondName, destination.index);
        if (!secondAlight || !secondBoard) continue;
        const first = distanceBetween(from, firstAlight);
        const candidate: Candidate = {
          cost: first + distanceBetween(firstBoard, secondAlight) + distanceBetween(secondBoard, destination),
          first,
          alight: firstAlight,
          board: firstBoard,
          secondAlight,
          secondBoard,
        };
        if (bestBefore(candidate, twoTransfers)) twoTransfers = candidate;
      }
    }
  }

  if (oneTransfer && twoTransfers && twoTransfers.cost < oneTransfer.cost) {
    return [
      { line: fromLine, stops: pathBetween(fromLine, from, twoTransfers.alight), role: "transfer" },
      { line: HK_LINES.find((line) => line.id === twoTransfers!.board.lineId)!, stops: pathBetween(HK_LINES.find((line) => line.id === twoTransfers!.board.lineId)!, twoTransfers.board, twoTransfers.secondAlight!), role: "transfer" },
      { line: destinationLine, stops: pathBetween(destinationLine, twoTransfers.secondBoard!, destination), role: "destination" },
    ];
  }
  if (oneTransfer) {
    return [
      { line: fromLine, stops: pathBetween(fromLine, from, oneTransfer.alight), role: "transfer" },
      { line: destinationLine, stops: pathBetween(destinationLine, oneTransfer.board, destination), role: "destination" },
    ];
  }
  if (twoTransfers) {
    const middleLine = HK_LINES.find((line) => line.id === twoTransfers!.board.lineId)!;
    return [
      { line: fromLine, stops: pathBetween(fromLine, from, twoTransfers.alight), role: "transfer" },
      { line: middleLine, stops: pathBetween(middleLine, twoTransfers.board, twoTransfers.secondAlight!), role: "transfer" },
      { line: destinationLine, stops: pathBetween(destinationLine, twoTransfers.secondBoard!, destination), role: "destination" },
    ];
  }
  return null;
}
