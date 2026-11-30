"use client";

import { useEffect } from "react";
import { logShareView } from "../actions";

/** Logs one opening per page load (the server ignores reloads within 30 minutes). */
export function ViewBeacon({ token }: { token: string }) {
  useEffect(() => {
    logShareView(token).catch(() => {});
  }, [token]);
  return null;
}
