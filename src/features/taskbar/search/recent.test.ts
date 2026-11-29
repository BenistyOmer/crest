import { test } from "node:test";
import assert from "node:assert/strict";
import { RECENT_MAX, readRecent, remember } from "./recent.ts";

test("what was run goes first, once, the oldest dropped past five; nothing blank is kept", () => {
  let list = remember([], { text: "volume 30", ai: false });
  list = remember(list, { text: "make it pink", ai: true });
  // Run again: back on top, not twice, in its latest form.
  list = remember(list, { text: "Volume 30 ", ai: false });
  assert.deepEqual(list, [{ text: "Volume 30", ai: false }, { text: "make it pink", ai: true }]);
  assert.deepEqual(remember(list, { text: "  ", ai: false }), list);
  for (let i = 0; i < 9; i++) list = remember(list, { text: `q${i}`, ai: false });
  assert.equal(list.length, RECENT_MAX);
  assert.equal(list[0].text, "q8");
});

test("a saved list is read back as it was, anything else as none", () => {
  assert.deepEqual(readRecent(JSON.stringify([{ text: "weather", ai: false }])), [{ text: "weather", ai: false }]);
  for (const bad of [null, "", "{", "42", JSON.stringify([{ text: 3 }]), JSON.stringify({ text: "x" })]) assert.deepEqual(readRecent(bad), [], String(bad));
  assert.equal(readRecent(JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ text: `q${i}`, ai: true })))).length, RECENT_MAX);
});
