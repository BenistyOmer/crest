// The note drawn with real bullets, numbers and checkboxes (ListNote in NotesView). The note itself stays the plain text it always
// was: "- item", "1. item", "- [ ] item" and "- [x] item", two spaces deeper for each list an item is nested in. These turn that
// text into the field's HTML and the field's HTML back into that text, so nothing else is saved. Pure, so it is tested without the app.

type Kind = "ul" | "ol" | "check";

/** A list line: its indent, then "- [ ] " or "- [x] ", "- ", or a number, a dot and a space, then its text. */
const ITEM = /^( *)(?:- \[( |x)\] |(-) |(\d{1,9})\. )(.*)$/;

const escape = (text: string) => text.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));

/**
 * The note's text as the field's HTML. Every "<" this returns opens a tag written here; the text itself is escaped, so a note can
 * hold "<script>" and it stays those characters.
 */
export function toHtml(text: string): string {
  const open: Kind[] = [];
  let out = "";
  const close = (depth: number) => {
    while (open.length > depth) out += open.pop() === "ol" ? "</ol>" : "</ul>";
  };
  for (const line of text.split("\n")) {
    const item = ITEM.exec(line);
    if (!item) {
      close(0);
      out += `<div>${escape(line) || "<br>"}</div>`;
      continue;
    }
    const [, indent, tick, bullet, number, rest] = item;
    const kind: Kind = tick !== undefined ? "check" : bullet ? "ul" : "ol";
    const depth = Math.floor(indent.length / 2) + 1;
    close(depth);
    // A list of another kind at this depth ends the one before it.
    if (open.length === depth && open[depth - 1] !== kind) close(depth - 1);
    while (open.length < depth) {
      open.push(kind);
      // A list that does not start at 1 keeps its number.
      out += kind === "check" ? "<ul data-check>" : kind === "ul" ? "<ul>" : number === "1" || open.length < depth ? "<ol>" : `<ol start="${Number(number)}">`;
    }
    out += `<li${tick === "x" ? " data-done" : ""}>${escape(rest) || "<br>"}</li>`;
  }
  close(0);
  return out;
}

const CHARACTERS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
/** The tags that stand on lines of their own. */
const BLOCKS = new Set(["div", "p", "ul", "ol", "li"]);

/** The field's HTML as the note's text: a line for each paragraph and each item, and before an item what marks it. Any other tag is left out, its text kept. */
export function toText(html: string): string {
  // Each open list: its next number, null when it has none, and whether it is a checklist.
  const lists: { next: number | null; check: boolean }[] = [];
  let out = "";
  const line = () => {
    if (out && !out.endsWith("\n")) out += "\n";
  };
  for (const [, close, tag, rest, text] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)/gi)) {
    const name = tag?.toLowerCase();
    if (text !== undefined) out += text.replace(/&(amp|lt|gt|quot|nbsp);/g, (_, c: string) => CHARACTERS[c]);
    else if (name === "br") out += "\n";
    else if (BLOCKS.has(name)) {
      line();
      if (name === "ul" || name === "ol") {
        if (close) lists.pop();
        else lists.push({ next: name === "ol" ? Number(/\sstart="?(\d{1,9})/.exec(rest)?.[1] ?? 1) : null, check: /\sdata-check\b/.test(rest) });
      } else if (name === "li" && !close) {
        const list = lists.at(-1);
        const marker = list?.next != null ? `${list.next++}. ` : list?.check ? (/\sdata-done\b/.test(rest) ? "- [x] " : "- [ ] ") : "- ";
        out += "  ".repeat(Math.max(lists.length - 1, 0)) + marker;
      }
    }
  }
  // The last line ends the text; it does not start another.
  return out.replace(/\n$/, "");
}

const STARTS = new Map([["-", "insertUnorderedList"], ["1.", "insertOrderedList"], ["[]", "check"], ["[ ]", "check"]]);

/** The list that the space after `before`, a paragraph's text up to the caret, starts: "-" a bulleted one, "1." a numbered one, "[]" a checklist. */
export function lineStart(before: string): string | null {
  return STARTS.get(before) ?? null;
}

/** The note's text without what marks its list lines, for counting its words: a "1." is none. */
export function unmarked(text: string): string {
  return text.replace(/^ *(?:- (?:\[[ x]\] )?|\d{1,9}\. )/gm, "");
}
