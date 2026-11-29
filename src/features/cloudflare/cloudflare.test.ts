import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudflareSince, dashboardZone, normalizeCloudflare } from "./cloudflare.ts";

test("today starts at the PC's midnight, sent in UTC without milliseconds as Rust checks it", () => {
  const now = new Date(2026, 10, 29, 15, 42, 7, 120);
  const midnight = new Date(2026, 10, 29);
  assert.equal(cloudflareSince(now), midnight.toISOString().replace(".000Z", "Z"));
  assert.match(cloudflareSince(now), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});

test("the dashboard opens on the zone picked, and on nothing without one", () => {
  assert.deepEqual(dashboardZone({ zone: "z", zoneName: "example.com", account: "a" }), { account: "a", zone: "example.com" });
  assert.equal(dashboardZone({ zone: "", zoneName: "", account: "" }), null);
});

test("a saved zone keeps its text fields, anything else is empty", () => {
  assert.deepEqual(normalizeCloudflare({ zone: "z", zoneName: "example.com", account: "a" }), { zone: "z", zoneName: "example.com", account: "a" });
  assert.deepEqual(normalizeCloudflare({ zone: 5, zoneName: "example.com" }), { zone: "", zoneName: "example.com", account: "" });
  assert.deepEqual(normalizeCloudflare(undefined), { zone: "", zoneName: "", account: "" });
});
