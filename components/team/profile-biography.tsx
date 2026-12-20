import type { ReactNode } from "react";

function renderInlineFormatting(text: string, keyPrefix: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={`${keyPrefix}-${index}`}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

export function FormattedText({
  text,
  className = "mt-4 space-y-4 text-sm leading-7 text-neutral-600",
  headingLevel = "h3",
  headingClassName = "text-base font-bold text-neutral-900"
}: {
  text: string;
  className?: string;
  headingLevel?: "h2" | "h3";
  headingClassName?: string;
}) {
  const blocks: Array<
    { type: "paragraph"; lines: string[] } |
    { type: "heading"; text: string; level: 2 | 3 }
  > = [];
  let paragraph: string[] = [];

  function flushParagraph() {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  }

  text.split(/\r?\n/).forEach(line => {
    if (line.startsWith("### ")) {
      flushParagraph();
      blocks.push({ type: "heading", text: line.slice(4), level: 3 });
    } else if (line.startsWith("## ")) {
      flushParagraph();
      blocks.push({ type: "heading", text: line.slice(3), level: 2 });
    } else if (!line.trim()) {
      flushParagraph();
    } else {
      paragraph.push(line);
    }
  });
  flushParagraph();

  return (
    <div className={className}>
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          const Heading = block.level === 3 && headingLevel === "h2" ? "h3" : headingLevel;
          return (
            <Heading key={index} className={headingClassName}>
              <strong>{renderInlineFormatting(block.text, `heading-${index}`)}</strong>
            </Heading>
          );
        }
        return (
          <p key={index} className="whitespace-pre-line">
            {block.lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex ? <br /> : null}
                {renderInlineFormatting(line, `paragraph-${index}-${lineIndex}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export function ProfileBiography({ biography }: { biography: string }) {
  return <FormattedText text={biography} />;
}
