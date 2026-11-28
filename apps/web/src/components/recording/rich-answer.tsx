"use client";

import { splitCitations } from "@opennotetaker/prompts";
import { FileAudio } from "lucide-react";
import Link from "next/link";
import { Emph } from "@/components/emph";
import { usePlayer } from "./player";

export type AnswerSource = { ref: string; recordingId: string; title: string };

/**
 * Assistant text: paragraphs, "- " bullets, **bold** and citations. [mm:ss] seeks the current
 * player; [R2 12:31] links to another recording at that minute. Never renders HTML.
 */
export function RichAnswer({ text, sources }: { text: string; sources?: AnswerSource[] }) {
  const { seek } = usePlayer();
  const line = (l: string) =>
    splitCitations(l).map((part, i) => {
      if (part.type === "time") {
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one line
            key={i}
            type="button"
            onClick={() => seek(part.seconds)}
            className="mx-0.5 rounded-md bg-foreground/10 px-1.5 py-0.5 text-xs tabular-nums hover:bg-foreground/20"
          >
            {part.label}
          </button>
        );
      }
      if (part.type === "source") {
        const source = sources?.find((s) => s.ref === part.ref);
        if (!source) return null; // a ref the model invented: drop it rather than mislead
        const href = `/recordings/${source.recordingId}${part.seconds != null ? `?t=${part.seconds}` : ""}`;
        return (
          <Link
            // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one line
            key={i}
            href={href}
            title={source.title}
            className="mx-0.5 inline-flex max-w-56 items-center gap-1 rounded-md bg-foreground/10 px-1.5 py-0.5 align-middle text-xs hover:bg-foreground/20"
          >
            <FileAudio className="size-3 shrink-0" />
            <span className="truncate">{source.title}</span>
            {part.label && (
              <span className="shrink-0 tabular-nums text-muted-foreground">{part.label}</span>
            )}
          </Link>
        );
      }
      // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one line
      return <Emph key={i} text={part.text} />;
    });
  // Group lines into paragraphs and "- " lists (a list may follow a sentence without a blank line).
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const l = raw.trimEnd();
    const isItem = l.trimStart().startsWith("- ");
    const last = blocks.at(-1);
    if (!l.trim()) {
      blocks.push({ list: false, lines: [] });
    } else if (last && last.list === isItem && (isItem || last.lines.length > 0)) {
      last.lines.push(isItem ? l.trimStart().slice(2) : l);
    } else {
      blocks.push({ list: isItem, lines: [isItem ? l.trimStart().slice(2) : l] });
    }
  }
  return (
    <div className="space-y-2 text-[15px] leading-relaxed">
      {blocks
        .filter((b) => b.lines.length > 0)
        .map((block, bi) =>
          block.list ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: static blocks
            <ul key={bi} className="space-y-1">
              {block.lines.map((l, li) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static lines
                <li key={li} className="flex gap-2">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-foreground/40" />
                  <span>{line(l)}</span>
                </li>
              ))}
            </ul>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: static blocks
            <p key={bi} className="whitespace-pre-line">
              {line(block.lines.join("\n"))}
            </p>
          ),
        )}
    </div>
  );
}
