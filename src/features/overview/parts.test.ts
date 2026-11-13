import { test } from "node:test";
import assert from "node:assert/strict";
import { OVERVIEW_PARTS, OVERVIEW_PARTS_DEFAULT, TILES, WINDOWS_ONLY, normalizeOverviewParts, overviewHeight, setOverviewPart, type OverviewParts } from "./parts.ts";

const only = (...on: (keyof OverviewParts)[]): OverviewParts => Object.fromEntries(OVERVIEW_PARTS.map((id) => [id, on.includes(id)])) as OverviewParts;

test("every part but the Recycle Bin shows by default, at today's height", () => {
  assert.ok(OVERVIEW_PARTS.every((id) => OVERVIEW_PARTS_DEFAULT[id] === (id !== "recycle")));
  assert.deepEqual(normalizeOverviewParts(undefined, false), OVERVIEW_PARTS_DEFAULT);
  assert.equal(overviewHeight(OVERVIEW_PARTS_DEFAULT, false), 252);
});

test("saved parts keep their booleans, anything else shows", () => {
  const p = normalizeOverviewParts({ weather: false, brightness: false, focus: "no", extra: false }, false);
  assert.equal(p.weather, false);
  assert.equal(p.brightness, false);
  assert.equal(p.focus, true);
  assert.ok(!("extra" in p));
  // An array is an object too, and holds no parts.
  assert.deepEqual(normalizeOverviewParts([false, false], false), OVERVIEW_PARTS_DEFAULT);
  assert.deepEqual(normalizeOverviewParts("clock", false), OVERVIEW_PARTS_DEFAULT);
});

test("a file with nothing left that always shows keeps the clock", () => {
  const none = { clock: false, weather: false, activity: false, focus: false, awake: false, volume: false };
  assert.equal(normalizeOverviewParts(none, false).clock, true);
  assert.equal(normalizeOverviewParts(none, true).clock, true);
  // The tiles never show on a Mac, so they cannot keep Overview there.
  const tiles = { clock: false, weather: false, activity: false };
  assert.equal(normalizeOverviewParts(tiles, true).clock, true);
  assert.equal(normalizeOverviewParts(tiles, false).clock, false);
});

test("the last part that always shows stays on; brightness and quick controls can always go", () => {
  const p = only("clock", "brightness", "controls");
  assert.equal(setOverviewPart(p, "clock", false, false), p);
  assert.equal(setOverviewPart(p, "brightness", false, false).brightness, false);
  assert.equal(setOverviewPart(p, "controls", false, false).controls, false);
  const both = setOverviewPart(p, "weather", true, false);
  assert.equal(both.weather, true);
  assert.equal(setOverviewPart(both, "clock", false, false).clock, false);
  // Nothing to change: the same object, so nothing is written.
  assert.equal(setOverviewPart(p, "clock", true, false), p);
  // On a Mac the tiles do not show, so they cannot keep Overview there.
  const mac = only("clock", "focus", "awake", "volume");
  assert.equal(setOverviewPart(mac, "clock", false, true), mac);
  assert.equal(setOverviewPart(mac, "clock", false, false).clock, false);
});

test("a hidden row gives back its height and its gap", () => {
  const off = (...ids: (keyof OverviewParts)[]) => overviewHeight({ ...OVERVIEW_PARTS_DEFAULT, ...Object.fromEntries(ids.map((id) => [id, false])) }, false);
  // The weather alone keeps the row, at its own 42 px instead of the clock's 54.
  assert.equal(off("clock"), 240);
  assert.equal(off("weather"), 252);
  assert.equal(off("clock", "weather"), 188);
  assert.equal(off("activity"), 198);
  assert.equal(off("focus", "awake"), 252);
  assert.equal(off("focus", "awake", "volume"), 202);
  // Brightness and quick controls grow the panel only while they show (OverviewView's requestSize).
  assert.equal(off("brightness", "controls"), 252);
  // Under the 150 px floor, which sizeFor raises it to.
  assert.equal(overviewHeight(only("clock"), false), 148);
  assert.equal(overviewHeight(only("weather"), false), 136);
});

test("the Recycle Bin's row is opt-in, Windows only, and never keeps Overview alone", () => {
  assert.equal(normalizeOverviewParts({ recycle: true }, false).recycle, true);
  assert.equal(normalizeOverviewParts({ recycle: "yes" }, false).recycle, false);
  // Its row and gap, on Windows only: a Mac or Linux has no backend for it.
  assert.equal(overviewHeight({ ...OVERVIEW_PARTS_DEFAULT, recycle: true }, false), 306);
  assert.equal(overviewHeight({ ...OVERVIEW_PARTS_DEFAULT, recycle: true }, true), 202);
  assert.ok(WINDOWS_ONLY.includes("recycle") && TILES.every((id) => WINDOWS_ONLY.includes(id)));
  // It can always go, and it does not count as a part that keeps Overview alone.
  const p = only("clock", "recycle");
  assert.equal(setOverviewPart(p, "recycle", false, false).recycle, false);
  assert.equal(setOverviewPart(p, "clock", false, false), p);
  assert.equal(normalizeOverviewParts(only("recycle"), false).clock, true);
});

test("a Mac never shows the tiles, so their row is never counted there", () => {
  assert.equal(overviewHeight(OVERVIEW_PARTS_DEFAULT, true), 202);
  assert.equal(overviewHeight(only("clock", "focus", "awake", "volume"), true), 148);
});

test("Linux counts the tiles but never the Recycle Bin's row", () => {
  const on = { ...OVERVIEW_PARTS_DEFAULT, recycle: true };
  assert.equal(overviewHeight(on, false, false), overviewHeight({ ...on, recycle: false }, false));
  assert.equal(overviewHeight(on, false), overviewHeight({ ...on, recycle: false }, false) + 54, "Windows keeps counting it");
});
