import { test } from "node:test";
import assert from "node:assert/strict";
import { listEdit } from "./list.ts";

/** The text and selection after `key`, with | for the caret (two for a selection); null when the key is left to the field. */
function press(marked: string, key: string, shift = false): string | null {
  const start = marked.indexOf("|");
  const end = marked.lastIndexOf("|") - (marked.lastIndexOf("|") > start ? 1 : 0);
  const text = marked.replaceAll("|", "");
  const edit = listEdit(text, start, end, key, shift);
  if (!edit) return null;
  const after = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  const tail = edit.end > edit.start ? `${after.slice(edit.start, edit.end)}|` : "";
  return `${after.slice(0, edit.start)}|${tail}${after.slice(edit.end)}`;
}

test("Enter continues a bullet and a numbered item, with the line's indent", () => {
  assert.equal(press("- milk|", "Enter"), "- milk\n- |");
  assert.equal(press("  - milk|", "Enter"), "  - milk\n  - |");
  assert.equal(press("1. open|", "Enter"), "1. open\n2. |");
  assert.equal(press("\t9. open|", "Enter"), "\t9. open\n\t10. |");
  // In the middle of an item the rest moves to the new one.
  assert.equal(press("- milk| and eggs\n- bread", "Enter"), "- milk\n- | and eggs\n- bread");
});

test("Enter on an item without text ends the list", () => {
  assert.equal(press("- milk\n- |", "Enter"), "- milk\n|");
  assert.equal(press("1. open\n  2. |\nafter", "Enter"), "1. open\n|\nafter");
});

test("a step added in the middle renumbers the steps that counted on from it", () => {
  assert.equal(press("1. a|\n2. b\n3. c\nend", "Enter"), "1. a\n2. |\n3. b\n4. c\nend");
  // Lines indented under a step stay with it; a number out of order stops the count.
  assert.equal(press("1. a|\n2. b\n  - under b\n3. c\n7. d", "Enter"), "1. a\n2. |\n3. b\n  - under b\n4. c\n7. d");
  assert.equal(press("1. a|\n\n2. b", "Enter"), "1. a\n2. |\n\n2. b");
  assert.equal(press("1. a|\n5. b", "Enter"), "1. a\n2. |\n5. b");
});

test("Tab indents a list line and Shift+Tab takes the indent back, the caret staying in its text", () => {
  assert.equal(press("- mi|lk", "Tab"), "  - mi|lk");
  assert.equal(press("- |mi|lk", "Tab"), "  - |mi|lk");
  assert.equal(press("  - mi|lk", "Tab", true), "- mi|lk");
  assert.equal(press(" 1. a|", "Tab", true), "1. a|");
  assert.equal(press("\t- a|", "Tab", true), "- a|");
  assert.equal(press(" |- a", "Tab", true), "|- a");
});

test("every other key and line is left to the field", () => {
  assert.equal(press("milk|", "Enter"), null);
  assert.equal(press("milk|", "Tab"), null);
  assert.equal(press("-milk|", "Enter"), null);
  assert.equal(press("1.5 litres|", "Enter"), null);
  assert.equal(press("|", "Enter"), null);
  assert.equal(press("\n|- a", "Enter"), null);
  assert.equal(press("- a|", "Enter", true), null);
  assert.equal(press("- a|", "a"), null);
  // Without indent Shift+Tab leaves the note, as it does on any line.
  assert.equal(press("- a|", "Tab", true), null);
  // A selection: Enter replaces it as always.
  assert.equal(press("- |a|", "Enter"), null);
  assert.equal(press("- |a\n- b|", "Enter"), null);
});

test("Tab over several lines moves the list lines among them and keeps them selected", () => {
  assert.equal(press("- a|a\n- b|b\n- c", "Tab"), "|  - aa\n  - bb|\n- c");
  assert.equal(press("x\n  - a|\ntext\n\t1. b|", "Tab", true), "x\n|- a\ntext\n1. b|");
  // The line the selection only reaches the start of stays.
  assert.equal(press("- |a\n- b\n|- c", "Tab"), "|  - a\n  - b|\n- c");
  // No list line among them, or none with indent to take back: the key is the field's.
  assert.equal(press("a|a\nb|b", "Tab"), null);
  assert.equal(press("- a|\n- b|", "Tab", true), null);
});
