import { describe, expect, it } from "vitest";
import { searchStations, startMode, stationsOnPath } from "./catalog";
import { lineFor } from "./catalog";
import { initialState, step } from "./matcher";
import { playbackFixes } from "./catalog";
import { planTransfer } from "./transfer";

function row(name: string, line: string) {
  const found = searchStations(name).find((station) => station.name === name && station.line === line);
  if (!found) throw new Error(`${name} ${line}`);
  return found;
}

describe("two transfers", () => {
  const destination = row("青梅", "青梅線");
  const riding = row("五反田", "山手線");
  const transfer = row("目黒", "山手線");
  const secondRiding = row("日野", "中央線");
  const secondTransfer = row("八王子", "中央線");
  const omeRiding = row("福生", "青梅線");
  const omeTransfer = row("河辺", "青梅線");

  function second(extra: Partial<Parameters<typeof planTransfer>[0]> = {}) {
    return planTransfer({
      destination,
      riding,
      transfer,
      changed: true,
      next: null,
      second: true,
      secondRiding,
      secondTransfer: null,
      changedAgain: false,
      ...extra,
    });
  }

  it("keeps the first transfer, then asks for a station on the next path", () => {
    expect(second({ secondRiding: null }).kind).toBe("need-second-line");
    expect(second({ secondTransfer: row("新宿", "中央線") }).kind).toBe("need-second-transfer");
    const planned = second({ secondTransfer });
    expect(planned.kind).toBe("to-second-transfer");
    if (planned.kind !== "to-second-transfer") return;
    expect(planned.target.pathId).toBe(secondRiding.pathId);
    expect(startMode(planned.target)).toBe("warn");
    expect(second({ secondTransfer: row("日野", "中央線") }).kind).toBe("to-second-transfer");
    const tooEarly = second({ secondTransfer: row("日野", "中央線") });
    if (tooEarly.kind === "to-second-transfer") expect(startMode(tooEarly.target)).toBe("blocked");
  });

  it("uses the same two-stop alert on a class A second transfer, then on the destination", () => {
    const planned = second({ secondRiding: omeRiding, secondTransfer: omeTransfer });
    expect(planned.kind).toBe("to-second-transfer");
    if (planned.kind !== "to-second-transfer") return;
    expect(startMode(planned.target)).toBe("auto");
    const transferLine = lineFor(planned.target.pathId!);
    let state = initialState();
    let alerts = 0;
    for (const fix of playbackFixes(transferLine!, 200, 2000, 1_700_000_000_000)) {
      const result = step(state, { fix, nowMs: fix.atMs }, transferLine!, planned.target.lineIndex!, 2);
      state = result.state;
      if (result.event.formal) {
        alerts += 1;
        expect(state.here).toBe(planned.target.lineIndex! - 2);
      }
    }
    expect(alerts).toBe(1);

    const last = second({
      secondRiding: omeRiding,
      secondTransfer: omeTransfer,
      changedAgain: true,
      next: destination,
    });
    expect(last.kind).toBe("to-destination");
    if (last.kind !== "to-destination") return;
    expect(startMode(last.target)).toBe("auto");
    const destLine = lineFor(last.target.pathId!);
    let again = initialState();
    let destAlerts = 0;
    for (const fix of playbackFixes(destLine!, 200, 2000, 1_700_000_000_000)) {
      const result = step(again, { fix, nowMs: fix.atMs }, destLine!, last.target.lineIndex!, 2);
      again = result.state;
      if (result.event.formal) {
        destAlerts += 1;
        expect(again.here).toBe(last.target.lineIndex! - 2);
      }
    }
    expect(destAlerts).toBe(1);
    expect(second({ changedAgain: true, next: null }).kind).toBe("need-final");
    expect(second({ changedAgain: true, next: riding }).kind).toBe("need-final");
  });
});

describe("one transfer", () => {
  const destination = row("青梅", "青梅線");
  const riding = row("五反田", "山手線");
  const transfer = row("目黒", "山手線");

  it("stays direct when the destination is on the line they are riding", () => {
    const plan = planTransfer({
      destination,
      riding: row("河辺", "青梅線"),
      transfer: null,
      changed: false,
      next: null,
    });
    expect(plan.kind).toBe("direct");
    if (plan.kind === "direct") expect(plan.target.id).toBe(destination.id);
  });

  it("does not treat matching company and line labels on a different path as direct", () => {
    const disconnectedRiding = { ...row("河辺", "青梅線"), pathId: "different-path" };
    const plan = planTransfer({
      destination,
      riding: disconnectedRiding,
      transfer: null,
      changed: false,
      next: null,
    });
    expect(plan.kind).toBe("need-transfer");
  });

  it("requires a transfer station on the current path, then the destination line", () => {
    expect(
      planTransfer({ destination, riding, transfer: null, changed: false, next: null }).kind,
    ).toBe("need-transfer");
    expect(
      planTransfer({
        destination,
        riding,
        transfer: row("新宿", "中央線"),
        changed: false,
        next: null,
      }).kind,
    ).toBe("need-transfer");
    const first = planTransfer({ destination, riding, transfer, changed: false, next: null });
    expect(first.kind).toBe("to-transfer");
    if (first.kind !== "to-transfer") return;
    expect(first.target.pathId).toBe(riding.pathId);
    expect(stationsOnPath(riding.pathId!).some((station) => station.id === transfer.id)).toBe(true);
    expect(startMode(first.target)).toBe("warn");

    expect(
      planTransfer({ destination, riding, transfer, changed: true, next: null }).kind,
    ).toBe("need-next");
    expect(
      planTransfer({ destination, riding, transfer, changed: true, next: riding }).kind,
    ).toBe("need-next");
    const second = planTransfer({ destination, riding, transfer, changed: true, next: destination });
    expect(second.kind).toBe("to-destination");
    if (second.kind === "to-destination") expect(startMode(second.target)).toBe("auto");
  });

  it("alerts two stops before the transfer, then two stops before the destination", () => {
    const first = planTransfer({ destination, riding, transfer, changed: false, next: null });
    if (first.kind !== "to-transfer") throw new Error("expected transfer leg");
    const transferLine = lineFor(first.target.pathId!);
    const fixes = playbackFixes(transferLine!, 50, 2000, 1_700_000_000_000);
    let state = initialState();
    let alerts = 0;
    for (const fix of fixes) {
      const result = step(state, { fix, nowMs: fix.atMs }, transferLine!, first.target.lineIndex!, 2);
      state = result.state;
      if (result.event.formal) {
        alerts += 1;
        expect(state.here).toBe(first.target.lineIndex! - 2);
      }
    }
    expect(alerts).toBe(1);
    expect(state.here).toBe(first.target.lineIndex);

    const second = planTransfer({ destination, riding, transfer, changed: true, next: destination });
    if (second.kind !== "to-destination") throw new Error("expected destination leg");
    const destLine = lineFor(second.target.pathId!);
    let again = initialState();
    let destAlerts = 0;
    for (const fix of playbackFixes(destLine!, 200, 2000, 1_700_000_000_000)) {
      const result = step(again, { fix, nowMs: fix.atMs }, destLine!, second.target.lineIndex!, 2);
      again = result.state;
      if (result.event.formal) {
        destAlerts += 1;
        expect(again.here).toBe(3);
      }
    }
    expect(destAlerts).toBe(1);
    expect(again.here).toBe(5);
  });
});
