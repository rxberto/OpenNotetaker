"use client";

import { Bot, Check, Copy, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { createIngestToken, revokeIngestToken } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Token = { id: string; label: string; lastUsedAt: string | null; revokedAt: string | null };

/**
 * Personal tokens, one card per scope: "ingest" (upload audio from the iOS Shortcut or scripts)
 * and "mcp" (read-only connector for Claude). A token only works for its own scope.
 */
export function IngestTokens({
  tokens,
  origin,
  scope = "ingest",
}: {
  tokens: Token[];
  origin: string;
  scope?: "ingest" | "mcp";
}) {
  const t = useTranslations(scope === "mcp" ? "settings.mcp" : "settings.tokens");
  const th = useTranslations("settings.howTo");
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  return (
    <section className="space-y-4 ont-card rounded-2xl p-5">
      <div>
        <h2 className="flex items-center gap-2 font-medium">
          {scope === "mcp" ? <Bot className="size-4" /> : <KeyRound className="size-4" />}{" "}
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await createIngestToken(label, scope);
            if (res) setCreated(res.token);
            setLabel("");
          });
        }}
      >
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("label")}
          maxLength={60}
        />
        <Button type="submit" disabled={pending}>
          {t("create")}
        </Button>
      </form>

      {created && (
        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
          <p className="text-sm font-medium">{t("createdTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("createdDescription")}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">
              {created}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(created);
                setCopied(true);
              }}
            >
              {copied ? <Check /> : <Copy />} {t("copy")}
            </Button>
          </div>
          {scope === "mcp" ? (
            <>
              <p className="pt-2 text-xs text-muted-foreground">{t("claudeCode")}</p>
              <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
                {`claude mcp add --transport http opennotetaker ${origin}/api/mcp \\\n  --header "Authorization: Bearer ${created}"`}
              </pre>
              <p className="pt-2 text-xs text-muted-foreground">{t("claudeDesktop")}</p>
              <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
                {JSON.stringify(
                  {
                    mcpServers: {
                      opennotetaker: {
                        command: "npx",
                        // Pinned version; the token goes in env, not in the visible arguments.
                        args: [
                          "-y",
                          "mcp-remote@0.17.2",
                          `${origin}/api/mcp`,
                          "--header",
                          // biome-ignore lint/suspicious/noTemplateCurlyInString: mcp-remote expands env vars itself
                          "Authorization:${ONT_AUTH}",
                        ],
                        env: { ONT_AUTH: `Bearer ${created}` },
                      },
                    },
                  },
                  null,
                  2,
                )}
              </pre>
              <p className="text-xs text-muted-foreground">{t("readOnly")}</p>
            </>
          ) : (
            <>
              <p className="pt-2 text-xs text-muted-foreground">{th("curl")}</p>
              <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
                {`curl -H "Authorization: Bearer ${created}" \\\n  -F file=@reunion.m4a ${origin}/api/ingest`}
              </pre>
            </>
          )}
        </div>
      )}

      {tokens.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {tokens.map((token) => (
            <li
              key={token.id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{token.label}</p>
                <p className="text-xs text-muted-foreground">
                  {token.revokedAt
                    ? t("revoked")
                    : token.lastUsedAt
                      ? t("lastUsed", { date: token.lastUsedAt })
                      : t("never")}
                </p>
              </div>
              {!token.revokedAt && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => start(() => revokeIngestToken(token.id))}
                >
                  {t("revoke")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
