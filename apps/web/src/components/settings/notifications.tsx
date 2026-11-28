"use client";

import { Bell, BellOff, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { setNotifyOnDone } from "@/app/(app)/actions";
import {
  currentSubscription,
  disablePush,
  enablePush,
  isIos,
  isStandalone,
  pushSupported,
} from "@/components/pwa/push";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

export function NotificationsSettings({ notifyOnDone }: { notifyOnDone: boolean }) {
  const t = useTranslations("settings.notifications");
  const [state, setState] = useState<"loading" | "on" | "off" | "unsupported" | "install">(
    "loading",
  );
  const [pending, start] = useTransition();

  useEffect(() => {
    if (isIos() && !isStandalone()) return setState("install");
    if (!pushSupported()) return setState("unsupported");
    currentSubscription().then((s) => setState(s ? "on" : "off"));
  }, []);

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="flex items-center gap-2 font-medium">
          <Bell className="size-4" /> {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      </div>

      {state === "install" && (
        <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm">
          <Smartphone className="mt-0.5 size-4 shrink-0" /> {t("installHint")}
        </p>
      )}
      {state === "unsupported" && (
        <p className="text-sm text-muted-foreground">{t("unsupported")}</p>
      )}

      {(state === "on" || state === "off") && (
        <Button
          variant={state === "on" ? "outline" : "default"}
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (state === "on") {
                await disablePush();
                setState("off");
                return;
              }
              const result = await enablePush();
              if (result === "granted") {
                setState("on");
                toast.success(t("enabled"));
              } else toast.error(result === "denied" ? t("denied") : t("error"));
            })
          }
        >
          {state === "on" ? <BellOff /> : <Bell />}
          {state === "on" ? t("disableDevice") : t("enableDevice")}
        </Button>
      )}

      <div className="flex items-center gap-3 text-sm">
        <Checkbox
          id="notify-on-done"
          defaultChecked={notifyOnDone}
          onCheckedChange={(checked) => start(() => setNotifyOnDone(checked === true))}
        />
        <label htmlFor="notify-on-done">{t("notifyOnDone")}</label>
      </div>
    </section>
  );
}
