import test from "node:test";
import assert from "node:assert/strict";
import { POWER_ACTIONS, normalizeOverviewPowerButtons, reorderOverviewPowerButtons, supportsOverviewPowerButton, visibleOverviewPowerButtons } from "./powerActions.ts";

test("settings from before power button customization keep the original buttons enabled and display off disabled", () => {
  const defaults = POWER_ACTIONS.map((id) => ({ id, visible: id !== "displayOff" }));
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
    { id: "displayOff", visible: false },
  ]);
});

test("all actions may be hidden and Windows-only actions stay off other platforms' lists", () => {
  const hidden = POWER_ACTIONS.map((id) => ({ id, visible: false }));
  assert.deepEqual(normalizeOverviewPowerButtons(hidden), hidden);
  assert.deepEqual(POWER_ACTIONS.filter((id) => supportsOverviewPowerButton(id, false, false)), ["lock", "sleep", "restart", "shutdown"]);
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
  assert.deepEqual(ids(true, true), ["lock", "sleep", "hibernate", "restart", "shutdown"]);
  assert.deepEqual(ids(true, false), ["lock", "sleep", "restart", "shutdown"]);
  assert.deepEqual(ids(false, false), ["lock", "sleep", "restart", "shutdown"]);
});

test("settings hide Hibernate when unavailable and dragging preserves its stored slot", () => {
  const defaults = normalizeOverviewPowerButtons(undefined);
  const shown = defaults.filter(({ id }) => supportsOverviewPowerButton(id, true, false));
  assert.deepEqual(shown.map(({ id }) => id), ["lock", "displayOff", "sleep", "restart", "shutdown"]);
  assert.equal(supportsOverviewPowerButton("hibernate", true, true), true);
  const reordered = reorderOverviewPowerButtons(defaults, ["shutdown", "lock", "displayOff", "sleep", "restart"], true, false);
  assert.deepEqual(reordered.map(({ id }) => id), ["shutdown", "lock", "displayOff", "hibernate", "sleep", "restart"]);
  assert.equal(reordered.find(({ id }) => id === "displayOff")?.visible, false);
});
