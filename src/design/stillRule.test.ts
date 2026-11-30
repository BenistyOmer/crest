import { test } from "node:test";
import assert from "node:assert/strict";
import { stillWanted } from "./stillRule.ts";

test("motion that runs on its own stands still only when the system reduces motion and Keep animations is off", () => {
  assert.equal(stillWanted(true, false), true);
  // Keep animations brings the equalizer and the scrolling texts back with the system's animations off (#118).
  assert.equal(stillWanted(true, true), false);
  assert.equal(stillWanted(false, false), false);
  assert.equal(stillWanted(false, true), false);
});
