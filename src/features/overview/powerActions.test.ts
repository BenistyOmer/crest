import test from "node:test";
import assert from "node:assert/strict";
import { POWER_ACTIONS, normalizeOverviewPowerButtons, supportsOverviewPowerButton, visibleOverviewPowerButtons } from "./powerActions.ts";

test("settings from before power button customization show all supported actions in default order", () => {
  const defaults = POWER_ACTIONS.map((id) => ({ id, visible: true }));
  assert.deepEqual(normalizeOverviewPowerButtons(undefined), defaults);
  assert.deepEqual(normalizeOverviewPowerButtons({ sleep: false }), defaults);
});

test("saved order and hidden actions survive normalization, with missing actions added once", () => {
  const saved = [
    { id: "restart", visible: true },
    { id: "sleep", visible: false },
    { id: "sleep", visible: true },
    { id: "obsolete", visible: false },
    null,
    { id: "hibernate", visible: "invalid" },
    { id: "lock", visible: true },
    { id: "shutdown", visible: false },
  ];
  assert.deepEqual(normalizeOverviewPowerButtons(saved), [
    { id: "restart", visible: true },
    { id: "sleep", visible: false },
    { id: "hibernate", visible: true },
    { id: "lock", visible: true },
    { id: "shutdown", visible: false },
    { id: "displayOff", visible: true },
  ]);
});

test("all actions may be hidden and Windows-only actions stay off other platforms' lists", () => {
  const hidden = POWER_ACTIONS.map((id) => ({ id, visible: false }));
  assert.deepEqual(normalizeOverviewPowerButtons(hidden), hidden);
  assert.deepEqual(POWER_ACTIONS.filter((id) => supportsOverviewPowerButton(id, false)), ["lock", "sleep", "restart", "shutdown"]);
});

test("the footer follows the saved order and skips hidden and unavailable actions", () => {
  const saved = normalizeOverviewPowerButtons([
    { id: "shutdown", visible: true },
    { id: "sleep", visible: false },
    { id: "hibernate", visible: false },
    { id: "displayOff", visible: true },
    { id: "restart", visible: false },
    { id: "lock", visible: true },
  ]);
  assert.deepEqual(visibleOverviewPowerButtons(saved, true, true).map(({ id }) => id), ["shutdown", "displayOff", "lock"]);
  assert.deepEqual(visibleOverviewPowerButtons(saved, false, false).map(({ id }) => id), ["shutdown", "lock"]);
});

test("the default footer retains every existing action the platform supports", () => {
  const defaults = normalizeOverviewPowerButtons(undefined);
  const ids = (windows: boolean, hibernate: boolean) =>
    visibleOverviewPowerButtons(defaults, windows, hibernate).map(({ id }) => id);
  assert.deepEqual(ids(true, true), ["lock", "displayOff", "sleep", "hibernate", "restart", "shutdown"]);
  assert.deepEqual(ids(true, false), ["lock", "displayOff", "sleep", "restart", "shutdown"]);
  assert.deepEqual(ids(false, false), ["lock", "sleep", "restart", "shutdown"]);
});
