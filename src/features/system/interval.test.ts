import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INTERVALS, normalizeInterval } from "./interval.ts";

test("the Hardware tool reads every 1, 2 or 3 seconds, once a second unless one of those is saved", () => {
  assert.deepEqual([...INTERVALS], [1, 2, 3]);
  for (const s of INTERVALS) assert.equal(normalizeInterval(s), s);
  for (const bad of [undefined, null, 0, 4, 1.5, "2", -1, Number.NaN]) assert.equal(normalizeInterval(bad), 1);
});

test("the Hardware header holds the interval and the ports button in one group, so neither lies over the other", () => {
  // Each HeaderActions is a layer of its own in the header's one grid cell: two of them in one tool overlap, and the top one takes
  // the clicks (the interval under the ports button, 1.4.1).
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  for (const view of ["./SystemView.tsx", "./MaterialSystem.tsx"]) assert.ok(!read(view).includes("<HeaderActions"), view);
  const ports = read("../ports/PortsPanel.tsx");
  assert.equal(ports.split("<HeaderActions").length - 1, 1);
  assert.match(read("./SystemView.tsx"), /<PortsEntry before=\{<IntervalSwitch \/>\} \/>/);
  assert.match(read("./MaterialSystem.tsx"), /<PortsEntry before=\{<IntervalSwitch \/>\} \/>/);
});
