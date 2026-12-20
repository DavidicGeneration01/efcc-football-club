export type TextFormat = "bold" | "heading" | "italic";

export type FormattedTextSelection = {
  text: string;
  selectionStart: number;
  selectionEnd: number;
};

export function applyTextFormatting(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  format: TextFormat
): FormattedTextSelection {
  let text = value;
  let nextSelectionStart = selectionStart;
  let nextSelectionEnd = selectionEnd;

  if (format === "heading") {
    const lineStart = selectionStart === 0 ? 0 : value.lastIndexOf("\n", selectionStart - 1) + 1;
    const lineEnd = value.indexOf("\n", selectionEnd);
    const blockEnd = lineEnd === -1 ? value.length : lineEnd;
    const selectedLines = value.slice(lineStart, blockEnd);
    const formattedLines = selectedLines
      .split("\n")
      .map(line => /^#{2,3}\s/.test(line) ? line : `## ${line}`)
      .join("\n");
    text = `${value.slice(0, lineStart)}${formattedLines}${value.slice(blockEnd)}`;
    nextSelectionStart = lineStart + 3;
    nextSelectionEnd = lineStart + formattedLines.length;
  } else {
    const marker = format === "bold" ? "**" : "*";
    const selectedText = value.slice(selectionStart, selectionEnd);
    const wrapped = selectedText
      ? `${marker}${selectedText}${marker}`
      : `${marker}${marker}`;
    text = `${value.slice(0, selectionStart)}${wrapped}${value.slice(selectionEnd)}`;
    nextSelectionStart = selectionStart + marker.length;
    nextSelectionEnd = selectedText
      ? nextSelectionStart + selectedText.length
      : nextSelectionStart;
  }

  return { text, selectionStart: nextSelectionStart, selectionEnd: nextSelectionEnd };
}
