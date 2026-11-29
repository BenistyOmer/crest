// What Enter, Tab and Shift+Tab do on a note line that starts with "- " or "1. ". Pure, so it is tested without the app around it.

/** Replace `from`..`to` with `insert`, then select `start`..`end`. */
export type ListEdit = { from: number; to: number; insert: string; start: number; end: number };

/** A list line: its indent, then "- " or a number, a dot and a space. */
const ITEM = /^([ \t]*)(?:-|(\d{1,9})\.) /;
const STEP = "  ";

/**
 * The edit a key makes on the list line the selection `start`..`end` is in, or null to leave the key to the field: any other line,
 * Enter with a selection, and Shift+Tab on a line without indent, so Tab still leaves the note from there. Tab over several lines
 * moves every list line among them.
 */
export function listEdit(text: string, start: number, end: number, key: string, shift: boolean): ListEdit | null {
  const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", start);
  const lineEnd = next < 0 ? text.length : next;
  if (end > lineEnd) {
    // Tab over several lines moves the list lines among them, and keeps them selected to move again.
    if (key !== "Tab") return null;
    // A selection that ends at the start of a line does not take that line.
    const last = text[end - 1] === "\n" ? end - 1 : end;
    const stop = text.indexOf("\n", last);
    const to = stop < 0 ? text.length : stop;
    const insert = text
      .slice(lineStart, to)
      .split("\n")
      .map((l) => (!ITEM.test(l) ? l : shift ? l.replace(/^(?:  |[ \t])/, "") : STEP + l))
      .join("\n");
    if (insert === text.slice(lineStart, to)) return null;
    return { from: lineStart, to, insert, start: lineStart, end: lineStart + insert.length };
  }
  const line = text.slice(lineStart, lineEnd);
  const item = ITEM.exec(line);
  if (!item) return null;
  const [marker, indent, number] = item;

  if (key === "Tab") {
    if (!shift) return { from: lineStart, to: lineStart, insert: STEP, start: start + STEP.length, end: end + STEP.length };
    const cut = line.startsWith(STEP) ? STEP.length : indent ? 1 : 0;
    if (!cut) return null;
    return { from: lineStart, to: lineStart + cut, insert: "", start: Math.max(lineStart, start - cut), end: Math.max(lineStart, end - cut) };
  }

  // Before the marker Enter is a plain new line, and so is Shift+Enter anywhere.
  if (key !== "Enter" || shift || start !== end || start < lineStart + marker.length) return null;
  // Enter on an item without text ends the list.
  if (!line.slice(marker.length).trim()) return { from: lineStart, to: lineEnd, insert: "", start: lineStart, end: lineStart };

  const head = number === undefined ? `\n${indent}- ` : `\n${indent}${Number(number) + 1}. `;
  const caret = start + head.length;
  if (number === undefined) return { from: start, to: start, insert: head, start: caret, end: caret };

  // A step added in the middle: the items after it that counted on from this one count one higher. Lines indented under them stay.
  let expected = Number(number) + 1;
  let rest = text.slice(start, lineEnd);
  let insert = head;
  let to = start;
  for (let at = lineEnd; at < text.length; ) {
    const stop = text.indexOf("\n", at + 1);
    const until = stop < 0 ? text.length : stop;
    const below = text.slice(at + 1, until);
    const found = ITEM.exec(below);
    if (found && found[1] === indent && Number(found[2]) === expected) {
      expected += 1;
      rest += `\n${indent}${expected}. ${below.slice(found[0].length)}`;
      insert = head + rest;
      to = until;
    } else if (below.startsWith(indent) && /^[ \t]/.test(below.slice(indent.length))) {
      rest += `\n${below}`;
    } else {
      break;
    }
    at = until;
  }
  return { from: start, to, insert, start: caret, end: caret };
}
