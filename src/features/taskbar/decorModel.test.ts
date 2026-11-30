import { test } from "node:test";
import assert from "node:assert/strict";
import { appBadge, badgeShown, buttonDecor, lineUnder, type Decor } from "./decorModel.ts";

const d = (id: number, overlay: string | null, progress: Decor["progress"] = null): Decor => ({ id, overlay, progress, tip: overlay ? `tip ${id}` : "" });

test("the window in front wins the overlay, else the first in order that has one", () => {
  const decor = { 1: d(1, "a"), 2: d(2, "b"), 3: d(3, null) };
  const wins = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(buttonDecor(wins, decor, 2).overlay, { img: "b", tip: "tip 2" });
  assert.deepEqual(buttonDecor(wins, decor, 3).overlay, { img: "a", tip: "tip 1" });
  assert.deepEqual(buttonDecor(wins, decor, null).overlay, { img: "a", tip: "tip 1" });
});

test("the progress comes from the first window that has one", () => {
  const p = { state: "paused", value: 0.3 } as const;
  const decor = { 1: d(1, "a"), 2: d(2, null, p) };
  assert.deepEqual(buttonDecor([{ id: 1 }, { id: 2 }], decor, 1).progress, p);
});

test("a button with no windows, or none reported, shows nothing", () => {
  assert.deepEqual(buttonDecor([], { 1: d(1, "a") }, 1), { overlay: null, progress: null });
  assert.deepEqual(buttonDecor([{ id: 5 }], { 1: d(1, "a") }, 5), { overlay: null, progress: null });
});

test("the progress line replaces the mark, but attention keeps its mark", () => {
  const p = { state: "normal", value: 0.5 } as const;
  assert.equal(lineUnder("open", p), "progress");
  assert.equal(lineUnder("front", p), "progress");
  assert.equal(lineUnder("attention", p), "mark");
  assert.equal(lineUnder("open", null), "mark");
});

test("an app's badge reaches every button of it: its window's group, its pinned entry, its entries", () => {
  const badges = { "msteams_8wekyb3d8bbwe!msteams": 3, "5319275a.whatsappdesktop_cv1g1gvanyjgm!app": "newMessage" };
  // An open app no pin owns: the group key is its lower-case AppUserModelID; a window's own button of it too.
  assert.equal(appBadge({ key: "msteams_8wekyb3d8bbwe!msteams", pins: [] }, badges), 3);
  assert.equal(appBadge({ key: "msteams_8wekyb3d8bbwe!msteams\n42", pins: [] }, badges), 3);
  // A pinned app, with or without windows: its Start entry, in any case.
  assert.equal(appBadge({ key: "shell:AppsFolder\\MSTeams_8wekyb3d8bbwe!MSTeams", pins: [] }, badges), 3);
  assert.equal(appBadge({ key: "c:\\x\\whatsapp.exe", pins: [{ id: "shell:AppsFolder\\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App" }] }, badges), "newMessage");
  assert.equal(appBadge({ key: "chrome", pins: [{ id: "C:\\chrome.exe" }] }, badges), null);
  assert.equal(appBadge({ key: "msteams_8wekyb3d8bbwe!msteams", pins: [] }, {}), null);
});

test("a count wins over an overlay and shows 99+ past 99; a glyph is a dot that yields to an overlay", () => {
  assert.deepEqual(badgeShown(3, true), { pill: "3", dot: false, overlay: false });
  assert.deepEqual(badgeShown(120, false), { pill: "99+", dot: false, overlay: false });
  assert.deepEqual(badgeShown("newMessage", false), { pill: null, dot: true, overlay: false });
  assert.deepEqual(badgeShown("busy", true), { pill: null, dot: false, overlay: true });
  assert.deepEqual(badgeShown(null, true), { pill: null, dot: false, overlay: true });
  assert.deepEqual(badgeShown(null, false), { pill: null, dot: false, overlay: false });
});
