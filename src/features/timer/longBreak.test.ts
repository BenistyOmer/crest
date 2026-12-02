import { test } from "node:test";
import assert from "node:assert/strict";
import { afterFocus, doneIn, isLong, type FocusSet } from "./longBreak.ts";

const H = 60 * 60 * 1000;

test("every 4th focus round is followed by the long break", () => {
  let set: FocusSet | undefined;
  const longs: boolean[] = [];
  for (let i = 0; i < 5; i++) {
    set = afterFocus(set, i * 1000);
    longs.push(isLong(set, i * 1000));
  }
  assert.deepEqual(longs, [false, false, false, true, false]);
  assert.equal(doneIn(set, 5000), 1);
});

test("a set left for over two hours starts over", () => {
  const set = afterFocus(afterFocus(undefined, 0), 1000);
  assert.equal(doneIn(set, 1000 + 2 * H), 2);
  assert.equal(doneIn(set, 1001 + 2 * H), 0);
  assert.deepEqual(afterFocus(set, 3 * H), { done: 1, at: 3 * H });
  assert.equal(doneIn(undefined, 0), 0);
});
