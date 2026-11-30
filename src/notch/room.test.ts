import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOSED_SIZE_DEFAULTS } from "./collapsed.ts";
import { roomMonitors, roomReach } from "./room.ts";

const monitors = [
  { name: "A", primary: false },
  { name: "B", primary: true },
  { name: "C", primary: false },
];

test("the notch's own monitor keeps the strip, every monitor with All, the main one with Follow", () => {
  assert.deepEqual(roomMonitors("chosen", "C", monitors), ["C"]);
  // No choice saved, or a monitor that is gone: the main one, where display.rs places the notch.
  assert.deepEqual(roomMonitors("chosen", null, monitors), ["B"]);
  assert.deepEqual(roomMonitors("chosen", "D", monitors), ["B"]);
  assert.deepEqual(roomMonitors("all", "C", monitors), ["A", "B", "C"]);
  // The notch hops with the pointer: the strip stays on the main monitor, so windows never jump with it.
  assert.deepEqual(roomMonitors("follow", "C", monitors), ["B"]);
  assert.deepEqual(roomMonitors("chosen", null, []), []);
});

const size = { ...CLOSED_SIZE_DEFAULTS, notchHeight: 36, lineThickness: 4, capsuleHeight: 30 };
const at = (line: number, workTop = 0) => ({ line, height: 1080, workTop });

test("the strip reaches from the edge to the closed notch's far side", () => {
  // On top: hanging from the screen's edge, or from a taskbar's on top 48 px down.
  assert.equal(roomReach("notch", "top", at(0), size, 5, 0), 36);
  assert.equal(roomReach("notch", "top", at(48, 48), size, 5, 0), 84);
  // At the bottom, above a 48 px taskbar: the line is the frame's y from the monitor's top.
  assert.equal(roomReach("notch", "bottom", at(1032), size, 5, 0), 84);
  assert.equal(roomReach("notch", "bottom", at(1080), size, 5, 0), 36);
  // The line with its own gap from the edge.
  assert.equal(roomReach("line", "top", at(0), size, 5, 6), 10);
});

test("the capsule counts only while it floats near the top", () => {
  assert.equal(roomReach("capsule", "top", at(0), size, 5, 0), 35);
  // It floats on the top frame whatever edge the notch had.
  assert.equal(roomReach("capsule", "bottom", at(1080), size, 5, 0), 35);
  // Down the screen it floats over the windows: no strip above it.
  assert.equal(roomReach("capsule", "top", at(0), size, 300, 0), 0);
});

test("a side edge or a broken place keeps no strip", () => {
  assert.equal(roomReach("notch", "left", at(0), CLOSED_SIZE_DEFAULTS, 5, 0), 0);
  assert.equal(roomReach("line", "right", at(1920), CLOSED_SIZE_DEFAULTS, 5, 0), 0);
  assert.equal(roomReach("notch", "top", at(Number.NaN), CLOSED_SIZE_DEFAULTS, 5, 0), 0);
});
