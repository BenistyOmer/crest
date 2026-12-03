import { test } from "node:test";
import assert from "node:assert/strict";
import { BAR_REST_MS, barRests, type BarUse } from "./rest.ts";

const idle: BarUse = { hovered: false, panel: false, menu: false, card: false, dragging: false, live: false };

test("the bar rests only when nothing uses it", () => {
  assert.equal(barRests(idle), true);
  // Each use on its own keeps it awake: the pointer, a panel, a menu, a preview card, a drag, its live glass.
  for (const key of Object.keys(idle) as (keyof BarUse)[]) assert.equal(barRests({ ...idle, [key]: true }), false, key);
});

test("the bar waits as long as the closed notch before it rests", () => {
  assert.equal(BAR_REST_MS, 20_000);
});
