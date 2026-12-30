import { test } from "node:test";
import assert from "node:assert/strict";
import { whatsNew } from "./model.ts";

test("what's new: an offered update first, then unseen changes, nothing on a fresh install", () => {
  const none = { available: null, dismissed: null, unseen: null };
  assert.equal(whatsNew(none), null);
  assert.deepEqual(whatsNew({ ...none, unseen: "0.3.1" }), { kind: "updated", version: "0.3.1" });
  assert.deepEqual(whatsNew({ ...none, available: "0.3.2" }), { kind: "available", version: "0.3.2" });
  assert.deepEqual(whatsNew({ ...none, available: "0.3.2", unseen: "0.3.1" }), { kind: "available", version: "0.3.2" });
  // Waved away: no daily reminder for that version, but the unseen changes still show, and the next version does too.
  assert.equal(whatsNew({ ...none, available: "0.3.2", dismissed: "0.3.2" }), null);
  assert.deepEqual(whatsNew({ available: "0.3.2", dismissed: "0.3.2", unseen: "0.3.1" }), { kind: "updated", version: "0.3.1" });
  assert.deepEqual(whatsNew({ ...none, available: "0.3.3", dismissed: "0.3.2" }), { kind: "available", version: "0.3.3" });
});

test("what's new: an upstream version the fork lacks is announced once, beside an offer or alone", () => {
  const none = { available: null, dismissed: null, unseen: null };
  const upstream = { kind: "missing", version: "1.5.2" } as const;
  assert.deepEqual(whatsNew({ ...none, upstream }), { kind: "upstream", version: "1.5.2" });
  assert.deepEqual(whatsNew({ ...none, upstream: { kind: "unsure", version: "1.5.2" } }), { kind: "upstream", version: "1.5.2", unsure: true });
  assert.deepEqual(whatsNew({ ...none, available: "1.5.1-fork.2", upstream }), { kind: "available", version: "1.5.1-fork.2", upstream: "1.5.2" });
  // Every later check finds the same version again: no second notice, not for an older one either, but one for the next.
  assert.equal(whatsNew({ ...none, upstream, announced: "1.5.2" }), null);
  assert.equal(whatsNew({ ...none, upstream, announced: "1.5.3" }), null);
  assert.deepEqual(whatsNew({ ...none, upstream: { kind: "missing", version: "1.5.10" }, announced: "1.5.2" }), { kind: "upstream", version: "1.5.10" });
  // The offer was waved away before upstream moved on.
  assert.deepEqual(whatsNew({ ...none, available: "1.5.1-fork.2", dismissed: "1.5.1-fork.2", upstream }), { kind: "upstream", version: "1.5.2" });
  // A failed check announces nothing.
  assert.equal(whatsNew({ ...none, upstream: { kind: "failed" } }), null);
});
