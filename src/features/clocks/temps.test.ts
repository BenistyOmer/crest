import { test } from "node:test";
import assert from "node:assert/strict";
import { FRESH_MS, cityTemps, parseTemps, savedTemps, tempsUrl } from "./temps.ts";

test("one request for every place, in the order given", () => {
  assert.equal(
    tempsUrl([{ lat: 51.5, lon: -0.12 }, { lat: 40.71, lon: -74 }]),
    "https://api.open-meteo.com/v1/forecast?latitude=51.5,40.71&longitude=-0.12,-74&current=temperature_2m",
  );
});

test("one place answers as an object, several as a list; a missing value is null", () => {
  assert.deepEqual(parseTemps({ current: { temperature_2m: 12.3 } }, 1), [12.3]);
  assert.deepEqual(parseTemps([{ current: { temperature_2m: 1 } }, { current: { temperature_2m: -4.5 } }], 2), [1, -4.5]);
  assert.deepEqual(parseTemps([{ current: { temperature_2m: 1 } }, { current: {} }, null], 3), [1, null, null]);
  assert.deepEqual(parseTemps({ error: true, reason: "x" }, 2), [null, null]);
  assert.deepEqual(parseTemps(null, 1), [null]);
  assert.deepEqual(parseTemps([{ current: { temperature_2m: "9" } }], 1), [null]);
});

test("the saved temperatures count while they are for the same places and fresh enough to show", () => {
  const url = tempsUrl([{ lat: 1, lon: 2 }]);
  const saved = { url, at: 1000, temps: [5] };
  assert.deepEqual(savedTemps(saved, url, 1000 + FRESH_MS), [5]);
  assert.equal(savedTemps(saved, "other", 1000), null);
  assert.equal(savedTemps(null, url, 1000), null);
  // Hours old: no longer the temperature now.
  assert.equal(savedTemps(saved, url, 1000 + 3 * 60 * 60_000), null);
  // Another window's saved value arrives as it is.
  assert.equal(savedTemps({ url, at: 1000, temps: "x" } as never, url, 1000), null);
});

test("the answers go back to their cities, and a city without a place gets none", () => {
  const p = { lat: 1, lon: 2 };
  assert.deepEqual(cityTemps([p, null, p], [10, 20]), [10, null, 20]);
  assert.deepEqual(cityTemps([p, p], [10]), [10, null]);
  assert.deepEqual(cityTemps([null, p], null), [null, null]);
});
