import { describe, expect, it } from "vitest";
import { flowRoles } from "./flow";

describe("drawn route", () => {
  it("marks the current station, the next stop, and the destination", () => {
    const roles = flowRoles({ count: 6, here: 3, next: 4, destination: 5 });
    expect(roles.map((role) => role.passed)).toEqual([true, true, true, false, false, false]);
    expect(roles[3]).toMatchObject({ here: true, next: false, destination: false });
    expect(roles[4]).toMatchObject({ here: false, next: true, destination: false });
    expect(roles[5]).toMatchObject({ here: false, next: false, destination: true });
  });

  it("marks the next stop when the position is still between stations", () => {
    const roles = flowRoles({ count: 6, here: null, next: 2, destination: 5 });
    expect(roles[0].passed).toBe(true);
    expect(roles[1].passed).toBe(true);
    expect(roles[2]).toMatchObject({ passed: false, next: true });
    expect(roles[5].destination).toBe(true);
  });
});
