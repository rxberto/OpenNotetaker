"use client";

import {
  CheckCircle2,
  KeyRound,
  Loader2,
  ReceiptText,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  removeBillingKeyAction,
  saveBillingKeyAction,
  syncBillingNowAction,
} from "@/app/(app)/settings/providers/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface BillingState {
  hint: string;
  apiKeyName: string | null;
  lastSyncAt: string | null;
  lastSyncOk: boolean | null;
  lastError: string | null;
  dataRefreshedAt: string | null;
}

/**
 * Real spend from Anthropic's billing (Admin API key, read-only). Without it, Claude costs are
 * computed from the tokens Anthropic bills on every response × the official price.
 */
export function BillingCard({ state, canEdit }: { state: BillingState | null; canEdit: boolean }) {
  const t = useTranslations("providers.billing");
  const te = useTranslations("providers.errors");
  const format = useFormatter();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const when = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" }) : "—";
  const showError = (error: string, reason?: string) => {
    const key = error === "verify" ? `billing_${reason ?? "error"}` : error;
    toast.error(te.has(key) ? te(key) : te("error"));
  };

  return (
    <section className="space-y-4 ont-card rounded-2xl p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
          <ReceiptText className="size-4" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="font-medium">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
      </div>

      {state ? (
        <div className="space-y-3 rounded-xl border p-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <KeyRound className="size-3.5" />
              <span className="font-mono">{state.hint}</span>
            </span>
            {state.lastSyncOk === true && (
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-3.5" /> {t("connected")}
              </span>
            )}
            {state.lastSyncOk === false && (
              <span className="flex items-center gap-1 text-red-600 dark:text-red-400">
                <XCircle className="size-3.5" />
                {t.has(`errors.${state.lastError}`)
                  ? t(`errors.${state.lastError}`)
                  : t("errors.error")}
              </span>
            )}
            {state.lastSyncOk === null && (
              <span className="text-muted-foreground">{t("pending")}</span>
            )}
          </div>
          <dl className="grid gap-1 text-muted-foreground sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt>{t("apiKey")}</dt>
            <dd className="text-foreground">{state.apiKeyName ?? "—"}</dd>
            <dt>{t("billedUntil")}</dt>
            <dd className="text-foreground">{when(state.dataRefreshedAt)}</dd>
            <dt>{t("lastSync")}</dt>
            <dd className="text-foreground">{when(state.lastSyncAt)}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await syncBillingNowAction();
                  if (res.ok) toast.success(t("syncQueued"));
                  else showError(res.error);
                })
              }
            >
              <RefreshCw /> {t("syncNow")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit || pending}
              onClick={() =>
                start(async () => {
                  const res = await removeBillingKeyAction();
                  if (res.ok) toast.success(t("removed"));
                  else showError(res.error);
                })
              }
            >
              <Trash2 /> {t("remove")}
            </Button>
          </div>
        </div>
      ) : null}

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          start(async () => {
            const res = await saveBillingKeyAction(value);
            setValue("");
            if (res.ok) toast.success(t("saved"));
            else showError(res.error, "reason" in res ? res.reason : undefined);
          });
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={state ? t("replacePlaceholder") : "sk-ant-admin01-…"}
          disabled={!canEdit || pending}
          aria-label={t("adminKey")}
          className="font-mono"
        />
        <Button type="submit" disabled={!canEdit || pending || !value.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          {t("connect")}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">{t("help")}</p>
    </section>
  );
}
