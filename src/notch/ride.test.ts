import { test } from "node:test";
import assert from "node:assert/strict";
import { rideGap } from "./ride.ts";

test("the bottom tool bar rides the shape's edge only once the panel has opened (#155)", () => {
  // Opening: the shape still grows from the closed notch, the bar keeps its place.
  assert.deepEqual(rideGap(80, 320, false), { gap: 0, settled: false });
  // The shape has reached the panel: from now on the bar follows its edge.
  assert.deepEqual(rideGap(319.6, 320, false), { gap: 0, settled: true });
  // A taller tool: the shape springs from 320 to 440 and the bar stays on its bottom edge, above where it will land.
  assert.deepEqual(rideGap(350, 440, true), { gap: -90, settled: true });
  // A shorter one: the bar stays down on the edge while the shape shrinks to it.
  assert.deepEqual(rideGap(400.4, 320, true), { gap: 80, settled: true });
});
