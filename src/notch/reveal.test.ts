import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsReveal, withReason } from "./reveal.ts";

test("the hidden notch comes out while any reason wants it, and goes back only when none does", () => {
  let r = withReason(new Set(), "status", true);
  r = withReason(r, "notice", true);
  r = withReason(r, "status", false);
  assert.equal(r.size, 1, "a notice still shows: the status alert's end does not hide it");
  assert.equal(withReason(r, "notice", false).size, 0);
});

test("with the island off, an alert brings it out only when chosen (#137)", () => {
  assert.equal(alertsReveal({ island: false, islandAlerts: true }, true), true);
  assert.equal(alertsReveal({ island: false, islandAlerts: false }, true), false);
  assert.equal(alertsReveal({ island: true, islandAlerts: true }, true), false, "a shown island needs no reveal");
  assert.equal(alertsReveal({ island: false, islandAlerts: true }, false), false, "no bar: the island shows anyway");
});
