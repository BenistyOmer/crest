import { test } from "node:test";
import assert from "node:assert/strict";
import { INTERVALS, normalizeInterval } from "./interval.ts";

test("the Hardware tool reads every 1, 2 or 3 seconds, once a second unless one of those is saved", () => {
  assert.deepEqual([...INTERVALS], [1, 2, 3]);
  for (const s of INTERVALS) assert.equal(normalizeInterval(s), s);
  for (const bad of [undefined, null, 0, 4, 1.5, "2", -1, Number.NaN]) assert.equal(normalizeInterval(bad), 1);
});
