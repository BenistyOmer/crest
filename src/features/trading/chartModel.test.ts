import { test } from "node:test";
import assert from "node:assert/strict";
import { nearestIndex, readoutSide, stockRange, tickFormat, tickIndexes, visible } from "./chartModel.ts";

test("the point under the pointer is the nearest, never past either end", () => {
  assert.equal(nearestIndex(0, 200, 5), 0);
  assert.equal(nearestIndex(200, 200, 5), 4);
  assert.equal(nearestIndex(60, 200, 5), 1);
  assert.equal(nearestIndex(-30, 200, 5), 0);
  assert.equal(nearestIndex(999, 200, 5), 4);
  // One point or none: nothing to move along.
  assert.equal(nearestIndex(100, 200, 1), 0);
  assert.equal(nearestIndex(100, 200, 0), -1);
});

test("the readout sits in the half away from the pointer, so it never covers the point", () => {
  assert.equal(readoutSide(20, 200), "right");
  assert.equal(readoutSide(180, 200), "left");
  assert.equal(readoutSide(100, 200), "right");
});

test("the time labels sit evenly inside the line, none on its edges", () => {
  assert.deepEqual(tickIndexes(101, 4), [13, 38, 63, 88]);
  assert.deepEqual(tickIndexes(3, 4), [0, 1, 2]);
  assert.deepEqual(tickIndexes(1, 4), []);
});

test("a day is labelled by the hour, weeks and months by the day, a year by the month", () => {
  const h = 3_600_000;
  assert.deepEqual(Object.keys(tickFormat(7 * h)), ["hour", "minute"]);
  assert.ok("day" in tickFormat(5 * 24 * h) && !("hour" in tickFormat(5 * 24 * h)));
  assert.ok("day" in tickFormat(30 * 24 * h));
  assert.deepEqual(tickFormat(365 * 24 * h), { month: "short" });
});

test("the Depot's ranges read a stock's session, five days, a month and a year", () => {
  assert.deepEqual(["1d", "7d", "30d", "all"].map((r) => stockRange[r as keyof typeof stockRange]), ["1d", "1w", "1m", "1y"]);
});

test("a day's chart draws the last session only, a longer one all of it", () => {
  const d = { line: [1, 2, 3, 4], times: [10, 20, 30, 40], day: 2 };
  assert.deepEqual(visible(d, "1d"), { values: [3, 4], times: [30_000, 40_000] });
  assert.deepEqual(visible(d, "7d"), { values: [1, 2, 3, 4], times: [10_000, 20_000, 30_000, 40_000] });
});
