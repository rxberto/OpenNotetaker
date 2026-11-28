export type DayPart = "morning" | "afternoon" | "evening";

/** Part of the day in the user's time zone: morning 6–13, afternoon 14–20, evening otherwise. */
export function dayPart(date: Date, timeZone: string): DayPart {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date),
  );
  if (hour >= 6 && hour < 14) return "morning";
  if (hour >= 14 && hour < 21) return "afternoon";
  return "evening";
}

/** "Roberto Gabriel" → "RG"; falls back to the email's first letter. */
export function initials(name: string | null | undefined, email: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length > 0)
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("");
  return (email?.[0] ?? "?").toUpperCase();
}

export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? "";
