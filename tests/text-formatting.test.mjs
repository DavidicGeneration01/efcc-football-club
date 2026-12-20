import test from "node:test";
import assert from "node:assert/strict";
import { applyTextFormatting } from "../lib/text-formatting.ts";

test("bold wraps selected text and preserves its selection", () => {
  assert.deepEqual(applyTextFormatting("Play fast", 5, 9, "bold"), {
    text: "Play **fast**",
    selectionStart: 7,
    selectionEnd: 11
  });
});

test("italic inserts paired markers at an empty selection", () => {
  assert.deepEqual(applyTextFormatting("Goal", 2, 2, "italic"), {
    text: "Go**al",
    selectionStart: 3,
    selectionEnd: 3
  });
});

test("heading formats the selected line without duplicating an existing heading", () => {
  assert.equal(applyTextFormatting("Intro\nTitle\nBody", 7, 11, "heading").text, "Intro\n## Title\nBody");
  assert.equal(applyTextFormatting("## Title", 3, 8, "heading").text, "## Title");
  assert.equal(applyTextFormatting("### Title", 4, 9, "heading").text, "### Title");
});
