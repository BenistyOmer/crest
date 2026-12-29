import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MIXER_CHROME, MIXER_ROW, mixerAfter, mixerPanelHeight, mixerRowsFit } from "./mixerLayout.ts";

test("Volume per app asks for one row's height per app, and never more than the window allows", () => {
  // One app: the chrome plus its row. Nothing to show still keeps one row, so the panel never collapses.
  assert.equal(mixerPanelHeight(1, 560), MIXER_CHROME + MIXER_ROW);
  assert.equal(mixerPanelHeight(0, 560), MIXER_CHROME + MIXER_ROW);
  assert.equal(mixerPanelHeight(8, 560), MIXER_CHROME + 8 * MIXER_ROW);
  // Taking the whole panel fits far more apps than the five rows the old hanging list showed.
  assert.ok(mixerPanelHeight(13, 560) <= 560 && mixerRowsFit(560) >= 13);
  // Past the window's usable height it stops growing and the list scrolls instead.
  assert.equal(mixerPanelHeight(40, 560), 560);
});

test("the rows that fit are the inverse of the height asked for", () => {
  for (const rows of [1, 3, 7, 12]) assert.equal(mixerRowsFit(mixerPanelHeight(rows, 560)), rows, `${rows}`);
  // A panel too short for even one row still reports one, so a caller never renders an empty list.
  assert.equal(mixerRowsFit(0), 1);
});

test("the wheel over a volume row scrolls the list and does not move that app's volume", () => {
  // A wheel on the bar used to step the volume, so scrolling the list changed whatever sat under the pointer.
  const code = readFileSync(new URL("./Mixer.tsx", import.meta.url), "utf8");
  const bar = code.slice(code.indexOf("export function LevelBar"));
  assert.ok(!bar.slice(0, bar.indexOf("\n}")).includes("onWheel"), "LevelBar must not handle the wheel");
});

test("the shortcut toggles a mixer in sight, and always shows one that comes out of hiding", () => {
  assert.equal(mixerAfter("toggle", false), true);
  assert.equal(mixerAfter("toggle", true), false);
  assert.equal(mixerAfter("show", false), true);
  assert.equal(mixerAfter("show", true), true);
});

test("the notch asks for the mixer without loading it at its start", () => {
  const notch = readFileSync(new URL("../../notch/Notch.tsx", import.meta.url), "utf8");
  assert.ok(!notch.includes('now-playing/Mixer"'), "Notch.tsx must import mixerRequest.ts, not Mixer.tsx");
});

test("the shortcut's request survives the open it triggers, so one press is enough", () => {
  // The shortcut opens the notch AND asks for the mixer, so the request is made before the Music view exists. Read as a counter
  // diffed against a value captured at mount, that first request looked unchanged and the mixer needed a second press.
  const mixer = readFileSync(new URL("./mixerRequest.ts", import.meta.url), "utf8");
  assert.ok(mixer.includes("createStore<MixerAsk | null>(null)"), "the request must be a request, not a count");
  assert.ok(mixer.includes("export const dropMixerRequest"), "the view must be able to put the request back");

  const view = readFileSync(new URL("./NowPlayingView.tsx", import.meta.url), "utf8");
  const effect = view.slice(view.indexOf("const asked = mixerRequest.use()"));
  const body = effect.slice(0, effect.indexOf("}, [asked]);"));
  // Taken when seen and dropped at once: no comparison against a mount-time value, which is what lost the first press.
  assert.ok(body.includes("if (!asked) return;") && body.includes("dropMixerRequest();"), body);
  assert.ok(!body.includes("lastAsked"), "a value captured at mount would swallow the opening press");
});
