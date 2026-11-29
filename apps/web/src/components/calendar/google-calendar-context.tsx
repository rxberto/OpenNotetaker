"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

type Ctx = {
  /** Google Calendar connected (and not waiting for a reconnect). */
  connected: boolean;
  /** uid → event link for items already added. */
  links: Record<string, string | null>;
  markAdded: (uid: string, link: string | null) => void;
};

const GoogleCalendarContext = createContext<Ctx>({
  connected: false,
  links: {},
  markAdded: () => {},
});

export function GoogleCalendarProvider({
  connected,
  links: initial,
  children,
}: {
  connected: boolean;
  links: Record<string, string | null>;
  children: ReactNode;
}) {
  const [links, setLinks] = useState(initial);
  const markAdded = useCallback(
    (uid: string, link: string | null) => setLinks((l) => ({ ...l, [uid]: link })),
    [],
  );
  const value = useMemo(() => ({ connected, links, markAdded }), [connected, links, markAdded]);
  return <GoogleCalendarContext.Provider value={value}>{children}</GoogleCalendarContext.Provider>;
}

export const useGoogleCalendar = () => useContext(GoogleCalendarContext);
