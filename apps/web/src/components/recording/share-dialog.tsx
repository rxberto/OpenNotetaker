"use client";

import { Check, Eye, Globe, Link2, Loader2, Lock, RefreshCw, Share2, X } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addSharePerson,
  createShareLink,
  getShareState,
  removeSharePerson,
  resetShareLink,
  type ShareResult,
  setShareAccess,
  setShareExpiry,
  setShareParts,
  stopSharing,
} from "@/app/(app)/share-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { OwnerShareState } from "@/lib/server/sharing";
import { SHARE_PARTS, type SharePart } from "@/lib/share-parts";

const EXPIRY_CHOICES = [null, 1, 7, 30] as const;

import { cn } from "@/lib/utils";

function Avatar({ label, muted }: { label: string; muted?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium uppercase",
        muted ? "bg-muted text-muted-foreground" : "bg-foreground text-background",
      )}
    >
      {label.slice(0, 1)}
    </span>
  );
}

/**
 * Share a recording like a Drive document: add people by email, choose general access
 * (restricted / anyone with the link), what is shared, copy the link, and see who opened it.
 */
export function ShareButton({
  recordingId,
  title,
  me,
}: {
  recordingId: string;
  title: string;
  me: { name: string | null; email: string | null };
}) {
  const t = useTranslations("recording.share");
  const format = useFormatter();
  const nowTick = useNow({ updateInterval: 30_000 });
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<OwnerShareState | null>(null);
  const [email, setEmail] = useState("");
  const [pending, start] = useTransition();
  const [confirmStop, setConfirmStop] = useState(false);

  const apply = (p: Promise<ShareResult>, after?: (s: OwnerShareState) => void) =>
    start(async () => {
      const r = await p;
      if (!r.ok) {
        toast.error(t(`errors.${r.error}` as never));
        return;
      }
      setState(r.state);
      after?.(r.state);
    });

  const onOpen = (o: boolean) => {
    setOpen(o);
    setConfirmStop(false);
    if (o) apply(getShareState(recordingId));
  };

  const copy = () =>
    apply(createShareLink(recordingId), async (s) => {
      if (!s.url) return;
      const url = new URL(s.url, window.location.origin).href;
      try {
        await navigator.clipboard.writeText(url);
        toast.success(s.access === "anyone" ? t("copiedAnyone") : t("copiedRestricted"));
      } catch {
        toast.message(url);
      }
    });

  const add = () => {
    const value = email.trim();
    if (!value) return;
    apply(addSharePerson(recordingId, value), () => setEmail(""));
  };

  const parts = state?.parts;
  const togglePart = (p: SharePart) =>
    parts && apply(setShareParts(recordingId, { ...parts, [p]: !parts[p] }));

  const ago = (d: Date | null) => (d ? format.relativeTime(new Date(d), nowTick) : null);

  return (
    <>
      <Button variant="outline" size="sm" className="rounded-full" onClick={() => onOpen(true)}>
        <Share2 />
        <span className="hidden sm:inline">{t("button")}</span>
      </Button>
      <Dialog open={open} onOpenChange={onOpen}>
        <DialogContent className="max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-2rem)] overflow-y-auto sm:max-w-lg md:max-w-4xl md:p-6 max-sm:top-[calc(env(safe-area-inset-top)+1rem)] max-sm:translate-y-0">
          <DialogHeader>
            <DialogTitle className="pr-6 text-balance">{t("title", { title })}</DialogTitle>
            <DialogDescription className="sr-only">{t("description")}</DialogDescription>
          </DialogHeader>

          {!state ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 md:gap-8">
              <div className="min-w-0 space-y-5">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    add();
                  }}
                >
                  <Input
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("addPlaceholder")}
                    aria-label={t("addPlaceholder")}
                    className="h-10 rounded-xl"
                  />
                  <Button
                    type="submit"
                    className="h-10 rounded-xl"
                    disabled={pending || !email.trim()}
                  >
                    {t("add")}
                  </Button>
                </form>

                <section className="space-y-3">
                  <h3 className="text-sm font-medium">{t("peopleWithAccess")}</h3>
                  <ul className="space-y-3 md:max-h-48 md:overflow-y-auto md:pr-1">
                    <li className="flex items-center gap-3">
                      <Avatar label={me.name ?? me.email ?? "?"} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {me.name ?? me.email} {t("you")}
                        </p>
                        {me.email && (
                          <p className="truncate text-xs text-muted-foreground">{me.email}</p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">{t("owner")}</span>
                    </li>
                    {state.people.map((p) => (
                      <li key={p.email} className="flex items-center gap-3">
                        <Avatar label={p.email} muted />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{p.email}</p>
                          <p className="text-xs text-muted-foreground">
                            {p.views > 0
                              ? t("openedTimes", { count: p.views, when: ago(p.last) ?? "" })
                              : t("notOpened")}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">{t("viewer")}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-full"
                          aria-label={t("remove", { email: p.email })}
                          disabled={pending}
                          onClick={() => apply(removeSharePerson(recordingId, p.email))}
                        >
                          <X className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="space-y-3">
                  <h3 className="text-sm font-medium">{t("generalAccess")}</h3>
                  <div className="grid gap-2">
                    {(["restricted", "anyone"] as const).map((a) => {
                      const Icon = a === "restricted" ? Lock : Globe;
                      const active = state.access === a;
                      return (
                        <button
                          key={a}
                          type="button"
                          disabled={pending}
                          onClick={() => !active && apply(setShareAccess(recordingId, a))}
                          aria-pressed={active}
                          className={cn(
                            "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                            active && "border-foreground bg-muted/60",
                          )}
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
                            <Icon className="size-4" />
                          </span>
                          <span className="min-w-0 space-y-0.5">
                            <span className="block text-sm font-medium">{t(`access.${a}`)}</span>
                            <span className="block text-xs text-muted-foreground">
                              {t(`access.${a}Hint`)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3">
                  <h3 className="text-sm font-medium">{t("expiry.title")}</h3>
                  <div className="flex flex-wrap gap-2">
                    {EXPIRY_CHOICES.map((d) => {
                      const active = d === null && !state.expiresAt;
                      return (
                        <button
                          key={String(d)}
                          type="button"
                          disabled={pending}
                          aria-pressed={active}
                          onClick={() => apply(setShareExpiry(recordingId, d))}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-muted",
                            active && "border-foreground bg-muted font-medium",
                          )}
                        >
                          {d === null ? t("expiry.never") : t("expiry.days", { count: d })}
                        </button>
                      );
                    })}
                  </div>
                  {state.expiresAt && (
                    <p
                      className={cn(
                        "text-xs",
                        new Date(state.expiresAt) <= new Date()
                          ? "font-medium text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {new Date(state.expiresAt) <= new Date()
                        ? t("expiry.expired", {
                            date: format.dateTime(new Date(state.expiresAt), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }),
                          })
                        : t("expiry.until", {
                            date: format.dateTime(new Date(state.expiresAt), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }),
                          })}
                    </p>
                  )}
                </section>
              </div>

              <div className="min-w-0 space-y-5">
                <section className="space-y-3">
                  <h3 className="text-sm font-medium">{t("whatIsShared")}</h3>
                  <div className="flex flex-wrap gap-2">
                    {SHARE_PARTS.map((p) => {
                      const on = !!parts?.[p];
                      return (
                        <button
                          key={p}
                          type="button"
                          disabled={pending}
                          aria-pressed={on}
                          onClick={() => togglePart(p)}
                          className={cn(
                            "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
                            on
                              ? "border-foreground bg-foreground text-background"
                              : "text-muted-foreground hover:bg-muted",
                          )}
                        >
                          {on && <Check className="size-3.5" />}
                          {t(`parts.${p}`)}
                        </button>
                      );
                    })}
                  </div>
                  {parts?.audio && (
                    <p className="text-xs text-muted-foreground">{t("audioNote")}</p>
                  )}
                </section>

                {state.shared && (
                  <section className="space-y-3">
                    <h3 className="flex items-center gap-2 text-sm font-medium">
                      <Eye className="size-4" /> {t("activity")}
                    </h3>
                    {state.views.total === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("noViews")}</p>
                    ) : (
                      <>
                        <p className="text-sm text-muted-foreground">
                          {t("viewsSummary", {
                            total: state.views.total,
                            people: state.views.viewers.length,
                          })}
                        </p>
                        <ul className="divide-y rounded-xl border md:max-h-52 md:overflow-y-auto">
                          {state.views.viewers.slice(0, 20).map((v) => (
                            <li key={v.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                              <span className="min-w-0 flex-1 truncate">
                                {v.email ?? t("anonymous", { n: v.anonymous ?? 0 })}
                              </span>
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {t("times", { count: v.count })} · {ago(v.last)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="sticky -bottom-4 z-10 flex-row flex-nowrap items-start justify-between gap-3 bg-popover sm:justify-between md:-bottom-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button
                variant="outline"
                className="rounded-full"
                disabled={pending || !state}
                onClick={copy}
              >
                {pending ? <Loader2 className="animate-spin" /> : <Link2 />}
                {t("copyLink")}
              </Button>
              {state?.shared && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      apply(resetShareLink(recordingId), () => toast.success(t("linkReset")))
                    }
                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw className="size-3" /> {t("resetLink")}
                  </button>
                  {confirmStop ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        apply(stopSharing(recordingId), () => {
                          setConfirmStop(false);
                          toast.success(t("stopped"));
                        })
                      }
                      className="font-medium text-destructive"
                    >
                      {t("stopConfirm")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmStop(true)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      {t("stop")}
                    </button>
                  )}
                </div>
              )}
            </div>
            <Button className="rounded-full" onClick={() => onOpen(false)}>
              {t("done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
