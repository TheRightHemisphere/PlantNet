import { describe, expect, it } from "vitest";
import { getFrameSampleTimes } from "./videoFrames";

describe("getFrameSampleTimes", () => {
  it("samples one midpoint per second across a 20-second recording", () => {
    expect(getFrameSampleTimes(20_000)).toHaveLength(20);
    expect(getFrameSampleTimes(20_000).slice(0, 2)).toEqual([500, 1_500]);
    expect(getFrameSampleTimes(20_000).at(-1)).toBe(19_500);
  });

  it("limits sampling to the configured recording duration", () => {
    expect(getFrameSampleTimes(30_000)).toHaveLength(20);
    expect(getFrameSampleTimes(30_000).at(-1)).toBe(19_500);
  });

  it("samples short recordings at their midpoint", () => {
    expect(getFrameSampleTimes(400)).toEqual([200]);
  });

  it("rejects invalid durations and intervals", () => {
    expect(() => getFrameSampleTimes(0)).toThrow(RangeError);
    expect(() => getFrameSampleTimes(Number.NaN)).toThrow(RangeError);
    expect(() => getFrameSampleTimes(1_000, 0)).toThrow(RangeError);
  });
});
