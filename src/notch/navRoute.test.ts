import { test } from "node:test";
import assert from "node:assert/strict";
import { navRoute } from "./navRoute.ts";

test("settings open in their window, natively", () => {
  assert.equal(navRoute("settings", "notch", true), "settings-window");
  assert.equal(navRoute("settings", "settings", true), "settings-window");
  assert.equal(navRoute("settings", "taskbar", true), "settings-window");
});

test("the first-run setup opens in the settings window too, natively", () => {
  assert.equal(navRoute("setup", "notch", true), "settings-window");
  assert.equal(navRoute("setup", "settings", true), "settings-window");
  assert.equal(navRoute("setup", "notch", false), "panel", "the demo keeps it in the panel");
});

test("the demo keeps settings in the panel", () => {
  assert.equal(navRoute("settings", "notch", false), "panel");
});

test("the demo with a desktop opens the settings in a window of their own, and its tools in the panel", () => {
  assert.equal(navRoute("settings", "notch", false, true), "settings-window");
  assert.equal(navRoute("media", "notch", false, true), "panel");
});

test("a tool asked for from another window opens in the notch", () => {
  assert.equal(navRoute("launcher", "settings", true), "notch");
  assert.equal(navRoute("launcher", "taskbar", true), "notch");
});

test("inside the notch a tool stays in the panel", () => {
  assert.equal(navRoute("media", "notch", true), "panel");
});
