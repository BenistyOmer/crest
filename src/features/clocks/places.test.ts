import { test } from "node:test";
import assert from "node:assert/strict";
import { zonePlace } from "./places.ts";

test("a zone's city has its place, an older spelling too; UTC and unknown names have none", () => {
  assert.deepEqual(zonePlace("Europe/Rome"), { lat: 41.9, lon: 12.48 });
  assert.deepEqual(zonePlace("America/Argentina/Buenos_Aires"), zonePlace("America/Buenos_Aires"));
  assert.deepEqual(zonePlace("Asia/Calcutta"), zonePlace("Asia/Kolkata"));
  assert.ok(zonePlace("Asia/Kolkata"));
  assert.ok(zonePlace("America/Los_Angeles")!.lon < -118);
  assert.ok(zonePlace("Australia/Sydney")!.lat < -33);
  assert.equal(zonePlace("UTC"), null);
  assert.equal(zonePlace("Etc/GMT+5"), null);
  assert.equal(zonePlace("Foo/constructor"), null);
  assert.equal(zonePlace("Foo/toString"), null);
});
