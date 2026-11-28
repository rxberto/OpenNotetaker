"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { createIngestToken, revokeIngestToken } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Token = { id: string; label: string; lastUsedAt: string | null; revokedAt: string | null };

export function IngestTokens({ tokens, origin }: { tokens: Token[]; origin: string }) {
  const t = useTranslations("settings.tokens");
  const th = useTranslations("settings.howTo");
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="flex items-center gap-2 font-medium">
          <KeyRound className="size-4" /> {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await createIngestToken(label);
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
          <p className="pt-2 text-xs text-muted-foreground">{th("curl")}</p>
          <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
            {`curl -H "Authorization: Bearer ${created}" \\\n  -F file=@reunion.m4a ${origin}/api/ingest`}
          </pre>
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
                      ? t("lastUsed", { date: new Date(token.lastUsedAt).toLocaleString("es-ES") })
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
