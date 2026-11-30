import { test } from "node:test";
import assert from "node:assert/strict";
import { lineStart, toHtml, toText, unmarked } from "./listHtml.ts";

test("list lines of the note become lists", () => {
  assert.equal(toHtml("a\n\nb"), "<div>a</div><div><br></div><div>b</div>");
  assert.equal(toHtml("- a\n- b\nc"), "<ul><li>a</li><li>b</li></ul><div>c</div>");
  assert.equal(toHtml("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  assert.equal(toHtml("- [ ] owed\n- [x] paid"), "<ul data-check><li>owed</li><li data-done>paid</li></ul>");
  // Nested as the web view nests on Tab: a list straight in a list.
  assert.equal(toHtml("- a\n  - b\n- c"), "<ul><li>a</li><ul><li>b</li></ul><li>c</li></ul>");
  assert.equal(toHtml("- a\n1. b\n- [ ] c"), "<ul><li>a</li></ul><ol><li>b</li></ol><ul data-check><li>c</li></ul>");
  assert.equal(toHtml("3. c\n4. d"), '<ol start="3"><li>c</li><li>d</li></ol>');
  assert.equal(toHtml("- "), "<ul><li><br></li></ul>");
  // No list: no space after the marker, or a marker the note does not know.
  assert.equal(toHtml("-a\n* b\n1.c"), "<div>-a</div><div>* b</div><div>1.c</div>");
});

test("nothing in the note's text becomes a tag", () => {
  const html = toHtml('<script>x()</script>\n- <img src="photo.jpg" onerror="x()">\n1. a & b');
  assert.equal(html, '<div>&lt;script&gt;x()&lt;/script&gt;</div><ul><li>&lt;img src="photo.jpg" onerror="x()"&gt;</li></ul><ol><li>a &amp; b</li></ol>');
  assert.deepEqual(html.match(/<\/?[a-z]+[^>]*>/g)?.filter((tag) => !/^<\/?(div|ul|ol|li|br)>$/.test(tag)), []);
});

test("the field's lists become the note's text again", () => {
  assert.equal(toText("first<div>second</div><div><br></div><div>fourth<br></div>"), "first\nsecond\n\nfourth");
  assert.equal(toText("<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul><div>after</div>"), "- a\n- b\n  - c\nafter");
  assert.equal(toText("<ol><li>a</li><ol><li>b</li><li>c</li></ol><li>d</li></ol>"), "1. a\n  1. b\n  2. c\n2. d");
  assert.equal(toText('<ul data-check=""><li data-done="">paid</li><li>owed</li></ul>'), "- [x] paid\n- [ ] owed");
  assert.equal(toText('<ol start="3"><li>c</li><li><br></li></ol>'), "3. c\n4. ");
  assert.equal(toText("<br>"), "");
  assert.equal(toText(""), "");
  // What the web view may leave around text is left out; the text stays.
  assert.equal(toText('<div><span style="font-size: 13px;">a</span> &lt;b&gt; &amp;amp; c&nbsp;d</div>'), "a <b> &amp; c d");
});

test("the note's text survives the way into the field and back", () => {
  for (const text of [
    "",
    "plain",
    "a\n\nb\n",
    "- a\n- b\n  - c\n    - d\n- e",
    "1. a\n2. b\n  1. c\n3. d",
    "- [ ] a\n- [x] b\n  - [ ] c",
    "title\n- a\n1. b\n- [x] c\nend",
    "7. g\n8. h",
    "- \n1. \n- [ ] ",
    "a < b & c > d\n- <b>not bold</b>",
    "  indented, no list\n-not a list",
  ])
    assert.equal(toText(toHtml(text)), text);
});

test("a marker and a space start a list", () => {
  assert.equal(lineStart("-"), "insertUnorderedList");
  assert.equal(lineStart("1."), "insertOrderedList");
  assert.equal(lineStart("[]"), "check");
  assert.equal(lineStart("[ ]"), "check");
  for (const no of ["", "a -", "2.", "*", "#", "constructor"]) assert.equal(lineStart(no), null);
});

test("the markers of list lines are no words", () => {
  assert.equal(unmarked("a\n- b\n  1. c\n- [x] d\n12. e"), "a\nb\nc\nd\ne");
});
