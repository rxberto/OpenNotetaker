"use client";

import type { Persona } from "@opennotetaker/prompts";
import {
  Briefcase,
  Check,
  GraduationCap,
  Handshake,
  Mic,
  Phone,
  Scale,
  Sparkles,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { type ProfileInput, saveProfile } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PERSONA_ICONS: Record<Persona, React.ComponentType<{ className?: string }>> = {
  student: GraduationCap,
  executive: Briefcase,
  sales: Handshake,
  calls: Phone,
  professional: Scale,
  creator: Mic,
  personal: User,
  other: Sparkles,
};
const PERSONA_ORDER: Persona[] = [
  "student",
  "executive",
  "sales",
  "calls",
  "professional",
  "creator",
  "personal",
  "other",
];
const LANGUAGES = ["es", "en", "ca", "eu", "gl", "pt", "fr", "it", "de"] as const;

const splitList = (v: string) =>
  v
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);

export function ProfileForm({
  initial,
  mode,
}: {
  initial: ProfileInput;
  mode: "onboarding" | "settings";
}) {
  const t = useTranslations("profile");
  const router = useRouter();
  const [persona, setPersona] = useState<Persona | null>(initial.persona);
  const [useCases, setUseCases] = useState<string[]>(initial.useCases);
  const [contextProfile, setContextProfile] = useState(initial.contextProfile);
  const [glossary, setGlossary] = useState(initial.glossary.join(", "));
  const [language, setLanguage] = useState(initial.analysisLanguage);
  const [pending, start] = useTransition();

  const suggestions = persona ? (t.raw(`useCaseSuggestions.${persona}`) as string[]) : [];
  const toggleUseCase = (u: string) =>
    setUseCases((prev) =>
      prev.includes(u) ? prev.filter((x) => x !== u) : [...prev, u].slice(0, 12),
    );

  const submit = () =>
    start(async () => {
      await saveProfile(
        {
          persona,
          useCases,
          contextProfile,
          glossary: splitList(glossary),
          analysisLanguage: language,
        },
        { finishOnboarding: mode === "onboarding" },
      );
      if (mode === "onboarding") router.push("/");
      else toast.success(t("saved"));
    });

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="font-medium">{t("personaTitle")}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PERSONA_ORDER.map((p) => {
            const Icon = PERSONA_ICONS[p];
            const active = persona === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPersona(p);
                  setUseCases((prev) => (prev.length ? prev : []));
                }}
                className={cn(
                  "flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition-colors",
                  active ? "border-foreground bg-foreground/[0.04]" : "hover:bg-muted",
                )}
              >
                <span className="flex w-full items-center justify-between">
                  <Icon className="size-5" />
                  {active && <Check className="size-4" />}
                </span>
                <span className="text-sm font-medium">{t(`personas.${p}.label`)}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`personas.${p}.description`)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {persona && suggestions.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-medium">{t("useCasesTitle")}</h2>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...suggestions, ...useCases])].map((u) => {
              const active = useCases.includes(u);
              return (
                <button
                  key={u}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleUseCase(u)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors",
                    active ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
                  )}
                >
                  {u}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <label htmlFor="context" className="font-medium">
          {t("contextTitle")}
        </label>
        <p className="text-sm text-muted-foreground">{t("contextHelp")}</p>
        <textarea
          id="context"
          value={contextProfile}
          onChange={(e) => setContextProfile(e.target.value)}
          maxLength={2000}
          rows={4}
          placeholder={
            persona ? t(`contextPlaceholders.${persona}`) : t("contextPlaceholders.other")
          }
          className="w-full resize-y rounded-2xl border bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </section>

      <section className="grid gap-6 sm:grid-cols-[1fr_200px]">
        <div className="space-y-2">
          <label htmlFor="glossary" className="font-medium">
            {t("glossaryTitle")}
          </label>
          <p className="text-sm text-muted-foreground">{t("glossaryHelp")}</p>
          <Input
            id="glossary"
            value={glossary}
            onChange={(e) => setGlossary(e.target.value)}
            placeholder={t("glossaryPlaceholder")}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="language" className="font-medium">
            {t("languageTitle")}
          </label>
          <p className="text-sm text-muted-foreground">{t("languageHelp")}</p>
          <select
            id="language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="h-9 w-full rounded-lg border bg-transparent px-3 text-sm"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {t(`languages.${l}`)}
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={pending} size="lg" className="rounded-full px-6">
          {mode === "onboarding" ? t("finish") : t("save")}
        </Button>
      </div>
    </div>
  );
}
