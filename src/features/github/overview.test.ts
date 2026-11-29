import { test } from "node:test";
import assert from "node:assert/strict";
import { compactCount, overviewScope } from "./overview.ts";

test("counts read at a glance: whole up to 999, then one decimal in k and M until it is not needed", () => {
  assert.deepEqual([0, 7, 999, 1000, 1234, 9950, 12_400, 999_499, 1_250_000].map(compactCount), ["0", "7", "999", "1k", "1.2k", "10k", "12k", "999k", "1.3M"]);
});

test("the overview reads the repo picked, else all of the user's own, and nothing without either", () => {
  assert.equal(overviewScope({ user: "andrealo20", repo: " andrealo20/crest " }), "andrealo20/crest");
  assert.equal(overviewScope({ user: " andrealo20 ", repo: "" }), "andrealo20");
  assert.equal(overviewScope({ user: "", repo: "" }), null);
});
