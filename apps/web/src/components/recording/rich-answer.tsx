"use client";

import { splitCitations } from "@opennotetaker/prompts";
import { Emph } from "@/components/emph";
import { usePlayer } from "./player";

/** Assistant text: paragraphs, "- " bullets, **bold** and clickable [mm:ss] citations. Never HTML. */
export function RichAnswer({ text }: { text: string }) {
  const { seek } = usePlayer();
  const line = (l: string) =>
    splitCitations(l).map((part, i) =>
      part.type === "time" ? (
        <button
          // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one line
          key={i}
          type="button"
          onClick={() => seek(part.seconds)}
          className="mx-0.5 rounded-md bg-foreground/10 px-1.5 py-0.5 text-xs tabular-nums hover:bg-foreground/20"
        >
          {part.label}
        </button>
      ) : (
        // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one line
        <Emph key={i} text={part.text} />
      ),
    );
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2 text-[15px] leading-relaxed">
      {blocks.map((block, bi) => {
        const lines = block.split("\n");
        const isList = lines.every((l) => l.trim().startsWith("- "));
        return isList ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static blocks
          <ul key={bi} className="space-y-1">
            {lines.map((l, li) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static lines
              <li key={li} className="flex gap-2">
                <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-foreground/40" />
                <span>{line(l.trim().slice(2))}</span>
              </li>
            ))}
          </ul>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static blocks
          <p key={bi} className="whitespace-pre-line">
            {line(block)}
          </p>
        );
      })}
    </div>
  );
}
