import assert from "node:assert/strict";
import test from "node:test";
import { weekTotal } from "./live.ts";

const days = (ns: number[]) => ns.map((n, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, n }));

test("the week's count adds up the last seven days, today included", () => {
  assert.equal(weekTotal(days([5, 5, 0, 104, 311, 357, 363, 1, 2])), 0 + 104 + 311 + 357 + 363 + 1 + 2);
  assert.equal(weekTotal(days([104, 311, 357, 363])), 1135);
  assert.equal(weekTotal([]), 0);
});
