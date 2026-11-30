import { describe, expect, it } from "vitest";
import { gradePath } from "./grade";

const open = {
  stationCount: 6,
  minGapM: 1300,
  buffersOverlap: false,
  subway: false,
  tunnel: false,
  parallel: false,
  ordered: true,
  loop: false,
};

describe("gradePath", () => {
  it("lets a spaced surface path auto-alert", () => {
    expect(gradePath(open)).toEqual({ grade: "A", reason: "auto" });
  });

  it("degrades dense, parallel, subway, and tunnel paths", () => {
    expect(gradePath({ ...open, minGapM: 800 }).reason).toBe("dense");
    expect(gradePath({ ...open, buffersOverlap: true }).reason).toBe("dense");
    expect(gradePath({ ...open, parallel: true }).reason).toBe("parallel");
    expect(gradePath({ ...open, subway: true }).reason).toBe("subway");
    expect(gradePath({ ...open, tunnel: true, minGapM: 800 }).reason).toBe("tunnel");
    expect(gradePath({ ...open, stationCount: 2 }).reason).toBe("short");
    expect(gradePath({ ...open, loop: true }).reason).toBe("loop");
  });
});