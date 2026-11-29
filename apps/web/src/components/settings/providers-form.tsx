"use client";

import { CheckCircle2, KeyRound, Loader2, Lock, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  reauthenticate,
  removeKey,
  saveAiChoice,
  saveKey,
  testKey,
} from "@/app/(app)/settings/providers/actions";
import { MODELS } from "@/app/(app)/settings/providers/models";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type KeyProvider = "anthropic" | "mistral" | "elevenlabs";
type KeyState = {
  envManaged: boolean;
  hint: string | null;
  updatedAt: string | null;
  verified: boolean | null;
};
type Choice = {
  llmProvider: "anthropic";
  llmModel: string;
  transcriptionProvider: "mistral" | "elevenlabs";
  transcriptionModel: string;
  monthlyBudgetEur: number | null;
  transcriptionMode: "single" | "hybrid";
};

function useResultToast() {
  const t = useTranslations("providers.errors");
  return (error: string) => toast.error(t.has(error) ? t(error) : t("error"));
}

function KeyField({
  provider,
  state,
  canEdit,
}: {
  provider: KeyProvider;
  state: KeyState;
  canEdit: boolean;
}) {
  const t = useTranslations("providers");
  const showError = useResultToast();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();

  const status = state.envManaged ? (
    <Badge variant="outline">
      <Lock /> {t("envManaged")}
    </Badge>
  ) : state.hint ? (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <KeyRound className="size-3.5" />
      <span className="font-mono">{state.hint}</span>
      {state.verified === true && (
        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-3.5" /> {t("verified")}
        </span>
      )}
      {state.verified === false && (
        <span className="flex items-center gap-1 text-red-600 dark:text-red-400">
          <XCircle className="size-3.5" /> {t("notVerified")}
        </span>
      )}
    </span>
  ) : (
    <span className="text-xs text-muted-foreground">{t("noKey")}</span>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{t("apiKey")}</span>
        {status}
      </div>
      {!state.envManaged && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value.trim()) return;
            start(async () => {
              const res = await saveKey(provider, value);
              setValue("");
              if (!res.ok) {
                showError(res.error);
                return;
              }
              if (res.verified) toast.success(t("savedVerified"));
              else toast.warning(t("savedNotVerified"));
            });
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={state.hint ? t("replacePlaceholder") : t(`placeholders.${provider}`)}
            disabled={!canEdit || pending}
            aria-label={t("apiKey")}
            className="font-mono"
          />
          <Button type="submit" disabled={!canEdit || pending || !value.trim()}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {t("saveKey")}
          </Button>
        </form>
      )}
      {(state.hint || state.envManaged) && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await testKey(provider);
                if (res.ok) toast.success(t("testOk"));
                else
                  showError(res.error === "verify" ? `verify_${res.reason ?? "error"}` : res.error);
              })
            }
          >
            {t("test")}
          </Button>
          {state.hint && !state.envManaged && (
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit || pending}
              onClick={() =>
                start(async () => {
                  const res = await removeKey(provider);
                  if (!res.ok) showError(res.error);
                })
              }
            >
              <Trash2 /> {t("remove")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Option({
  selected,
  disabled,
  onClick,
  title,
  description,
  badge,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick?: () => void;
  title: string;
  description: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 ont-card rounded-xl p-3 text-left transition-colors",
        selected ? "border-foreground bg-foreground/[0.04]" : "hover:bg-muted",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
      )}
    >
      <span className="flex w-full items-center justify-between gap-2 text-sm font-medium">
        {title}
        {badge && <Badge variant="outline">{badge}</Badge>}
      </span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}

export function ProvidersForm({
  initial,
  keys,
  audit,
  recentAuthUntil,
}: {
  initial: Choice;
  keys: Record<KeyProvider, KeyState>;
  audit: { action: string; target: string | null; at: string; email: string | null }[];
  recentAuthUntil: number | null;
}) {
  const t = useTranslations("providers");
  const showError = useResultToast();
  const [choice, setChoice] = useState<Choice>(initial);
  const [pending, start] = useTransition();
  const canEdit = recentAuthUntil !== null && recentAuthUntil > Date.now();
  const stt = choice.transcriptionProvider;

  return (
    <div className="space-y-6">
      {!canEdit && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 sm:flex-row sm:items-center">
          <ShieldAlert className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="flex-1 text-sm">{t("reauthNeeded")}</p>
          <form action={reauthenticate}>
            <Button type="submit" size="sm">
              {t("reauth")}
            </Button>
          </form>
        </div>
      )}

      <section className="space-y-4 ont-card rounded-2xl p-5">
        <div>
          <h2 className="font-medium">{t("llmTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("llmDescription")}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Option selected title="Claude (Anthropic)" description={t("claudeDescription")} />
          <Option
            selected={false}
            disabled
            title="ChatGPT (OpenAI)"
            description={t("openaiDescription")}
            badge={t("soon")}
          />
        </div>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">{t("model")}</span>
          <select
            value={choice.llmModel}
            onChange={(e) => setChoice({ ...choice, llmModel: e.target.value })}
            disabled={!canEdit}
            className="h-9 w-full rounded-lg border bg-transparent px-3"
          >
            {MODELS.anthropic.map((m) => (
              <option key={m.id} value={m.id}>
                {t(`models.${m.id}`)}
              </option>
            ))}
          </select>
        </label>
        <KeyField provider="anthropic" state={keys.anthropic} canEdit={canEdit} />
      </section>

      <section className="space-y-4 ont-card rounded-2xl p-5">
        <div>
          <h2 className="font-medium">{t("sttTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("sttDescription")}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["mistral", "elevenlabs"] as const).map((p) => (
            <Option
              key={p}
              selected={stt === p}
              disabled={!canEdit}
              onClick={() =>
                setChoice({
                  ...choice,
                  transcriptionProvider: p,
                  transcriptionModel: MODELS[p][0].id,
                })
              }
              title={t(`stt.${p}.title`)}
              description={t(`stt.${p}.description`)}
            />
          ))}
        </div>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">{t("model")}</span>
          <select
            value={choice.transcriptionModel}
            onChange={(e) => setChoice({ ...choice, transcriptionModel: e.target.value })}
            disabled={!canEdit}
            className="h-9 w-full rounded-lg border bg-transparent px-3"
          >
            {MODELS[stt].map((m) => (
              <option key={m.id} value={m.id}>
                {t(`models.${m.id}`)}
              </option>
            ))}
          </select>
        </label>
        <KeyField key={stt} provider={stt} state={keys[stt]} canEdit={canEdit} />

        {(() => {
          const other = stt === "mistral" ? "elevenlabs" : "mistral";
          const hasKey = (k: KeyState) => k.envManaged || !!k.hint;
          const bothKeys = hasKey(keys[stt]) && hasKey(keys[other]);
          const hybrid = choice.transcriptionMode === "hybrid";
          return (
            <div className="space-y-3 rounded-xl border p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{t("hybrid.title")}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("hybrid.description", {
                      primary: t(`stt.${stt}.title`),
                      other: t(`stt.${other}.title`),
                    })}
                  </p>
                </div>
                <Switch
                  checked={hybrid && bothKeys}
                  disabled={!canEdit || !bothKeys}
                  aria-label={t("hybrid.title")}
                  onCheckedChange={(on) =>
                    setChoice({ ...choice, transcriptionMode: on ? "hybrid" : "single" })
                  }
                />
              </div>
              {!bothKeys && (
                <p className="text-xs text-muted-foreground">
                  {t("hybrid.needsBoth", { other: t(`stt.${other}.title`) })}
                </p>
              )}
              <KeyField key={other} provider={other} state={keys[other]} canEdit={canEdit} />
              <p className="text-xs text-muted-foreground">{t("hybrid.privacy")}</p>
            </div>
          );
        })()}
      </section>

      <section className="space-y-3 ont-card rounded-2xl p-5">
        <div>
          <h2 className="font-medium">{t("budgetTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("budgetDescription")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={0}
            step={1}
            inputMode="decimal"
            value={choice.monthlyBudgetEur ?? ""}
            placeholder={t("noBudget")}
            disabled={!canEdit}
            onChange={(e) =>
              setChoice({
                ...choice,
                monthlyBudgetEur: e.target.value === "" ? null : Number(e.target.value),
              })
            }
            className="max-w-40"
          />
          <span className="text-sm text-muted-foreground">€ / {t("month")}</span>
        </div>
      </section>

      <Button
        size="lg"
        className="rounded-full px-6"
        disabled={!canEdit || pending}
        onClick={() =>
          start(async () => {
            const res = await saveAiChoice(choice);
            if (res.ok) toast.success(t("saved"));
            else showError(res.error);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        {t("save")}
      </Button>

      <section className="space-y-3 ont-card rounded-2xl p-5">
        <h2 className="font-medium">{t("auditTitle")}</h2>
        {audit.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("auditEmpty")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {audit.map((a) => (
              <li key={`${a.at}-${a.action}`} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">
                    {t.has(`audit.${a.action}`) ? t(`audit.${a.action}`) : a.action}
                  </span>
                  {a.target && <span className="text-muted-foreground"> · {a.target}</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {a.email ?? "—"} · {a.at}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
