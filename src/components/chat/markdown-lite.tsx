import React from "react";

/**
 * Safe inline formatter supporting **bold** and `code` without dangerouslySetInnerHTML.
 */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-forest-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-cream-200 px-1.5 py-0.5 font-mono text-[12px] text-forest-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownLite({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="my-1.5 space-y-1 pl-4 list-disc marker:text-saffron-500">
        {listItems.map((item, i) => (
          <li key={i} className="text-[14px] leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      return;
    }
    if (line.startsWith("- ") || line.startsWith("• ")) {
      listItems.push(line.slice(2));
      return;
    }
    flushList(i);
    blocks.push(
      <p key={`p-${i}`} className="text-[14px] leading-relaxed my-1 first:mt-0 last:mb-0">
        {renderInline(line)}
      </p>
    );
  });
  flushList(lines.length);

  return <div className="space-y-0.5 text-forest-900/90">{blocks}</div>;
}
