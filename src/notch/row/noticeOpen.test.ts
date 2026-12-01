import assert from "node:assert/strict";
import test from "node:test";
import { pointedOpen } from "./noticeOpen.ts";

const open = () => {};

test("a hover that opens the notch over a notice opens what a click on it would, before a row part", () => {
  assert.deepEqual(pointedOpen({ tool: "hardware", notice: open, at: 1000 }, 1500, 1500, true), { notice: open });
  // Without the hover-parts option a notice still counts: it is the notice's own action, not a part of the row.
  assert.deepEqual(pointedOpen({ tool: null, notice: open, at: 1000 }, 1500, 1500, false), { notice: open });
});

test("a row part counts only with the hover-parts option, and both only while fresh", () => {
  assert.deepEqual(pointedOpen({ tool: "weather", notice: null, at: 1000 }, 1500, 1500, true), { tool: "weather" });
  assert.equal(pointedOpen({ tool: "weather", notice: null, at: 1000 }, 1500, 1500, false), null);
  assert.equal(pointedOpen({ tool: "weather", notice: open, at: 1000 }, 2500, 1500, true), null);
  assert.equal(pointedOpen({ tool: null, notice: null, at: 0 }, 1500, 1500, true), null);
});
