"use client";

import { AudioLines, CheckCircle2, Loader2, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  connectPlaud,
  removePlaud,
  syncPlaudNow,
  toggleAutoProcess,
} from "@/app/(app)/settings/plaud-actions";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export type PlaudState = {
  status: "active" | "reauth" | "error";
  lastSync: string | null;
} | null;

const FLOW = ["recorder", "app", "cloud", "server", "push"] as const;

/** Settings → Audio sources → Plaud: connect once, recordings then arrive on their own. */
export function PlaudConnect({
  state,
  autoProcess,
}: {
  state: PlaudState;
  /** New recordings are transcribed and analysed on arrival (else they wait for "Generate"). */
  autoProcess: boolean;
}) {
  const t = useTranslations("settings.plaud");
  const params = useSearchParams();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [since, setSince] = useState<"new" | "7" | "30">("new");
  const [confirming, setConfirming] = useState(false);
  const [auto, setAuto] = useState(autoProcess);
  const [saving, startSaving] = useTransition();

  // Result of the OAuth round trip (?plaud=connected|denied|error), shown once.
  useEffect(() => {
    const result = params.get("plaud");
    if (!result) return;
    if (result === "connected") toast.success(t("toast.connected"));
    else toast.error(t(result === "denied" ? "toast.denied" : "toast.error"));
    router.replace("/settings#sources", { scroll: false });
  }, [params, router, t]);

  const connectForm = (label: string, withSince: boolean) => (
    <form action={connectPlaud} className="space-y-4">
      {withSince && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("since.label")}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["new", "7", "30"] as const).map((v) => (
              <label
                key={v}
                className={cn(
                  "flex cursor-pointer flex-col rounded-xl border px-3 py-2.5 text-sm transition-colors hover:bg-muted",
                  since === v && "border-foreground/40 bg-foreground/[0.05]",
                )}
              >
                <input
                  type="radio"
                  name="since"
                  value={v}
                  checked={since === v}
                  onChange={() => setSince(v)}
                  className="sr-only"
                />
                <span className="font-medium">{t(`since.${v}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`since.${v}Hint`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Button type="submit" className="rounded-full">
        <AudioLines /> {label}
      </Button>
    </form>
  );

  return (
    <section id="sources" className="scroll-mt-20 space-y-5 ont-card rounded-2xl p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
          <AudioLines className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        {state && (
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              state.status === "active" &&
                "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
              state.status === "reauth" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
              state.status === "error" && "bg-muted text-muted-foreground",
            )}
          >
            {state.status === "active" ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <TriangleAlert className="size-3.5" />
            )}
            {t(`status.${state.status}`)}
          </span>
        )}
      </div>

      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {FLOW.map((step, i) => (
          <li key={step} className="flex items-center gap-2">
            <span className="rounded-full border px-2 py-0.5">{t(`flow.${step}`)}</span>
            {i < FLOW.length - 1 && <span aria-hidden>→</span>}
          </li>
        ))}
      </ol>

      {/* Shown before connecting too: an import of the last 30 days shouldn't spend by surprise. */}
      <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
        <div className="min-w-0 flex-1">
          <p id="plaud-auto-label" className="text-sm font-medium">
            {t("autoProcess.label")}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {t(auto ? "autoProcess.hintOn" : "autoProcess.hintOff")}
          </p>
        </div>
        <Switch
          checked={auto}
          aria-labelledby="plaud-auto-label"
          disabled={saving}
          className="mt-0.5"
          onCheckedChange={(next) => {
            setAuto(next);
            startSaving(async () => {
              try {
                await toggleAutoProcess(next);
                toast.success(t(next ? "autoProcess.toast.on" : "autoProcess.toast.off"));
              } catch {
                setAuto(!next);
                toast.error(t("autoProcess.toast.error"));
              }
            });
          }}
        />
      </div>

      {!state && connectForm(t("connect"), true)}

      {state?.status === "reauth" && (
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <p className="text-sm">{t("reauthText")}</p>
          {connectForm(t("reconnect"), false)}
        </div>
      )}

      {state && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted-foreground">
            {state.lastSync ? t("lastSync", { when: state.lastSync }) : t("neverSynced")}
            {state.status === "error" && ` · ${t("errorHint")}`}
          </p>
          {state.status !== "reauth" && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await syncPlaudNow();
                  if (res.ok) toast.success(t("toast.syncing"));
                  else toast.error(t("toast.slowDown"));
                  setTimeout(() => router.refresh(), 4000);
                })
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("syncNow")}
            </Button>
          )}
          {confirming ? (
            <span className="flex items-center gap-2">
              <span className="text-sm">{t("confirmDisconnect")}</span>
              <Button
                variant="destructive"
                size="sm"
                className="rounded-full"
                onClick={() =>
                  start(async () => {
                    await removePlaud();
                    setConfirming(false);
                    toast.success(t("toast.disconnected"));
                  })
                }
              >
                {t("disconnect")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                {t("cancel")}
              </Button>
            </span>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground"
              onClick={() => setConfirming(true)}
            >
              <Unplug /> {t("disconnect")}
            </Button>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </section>
  );
}
