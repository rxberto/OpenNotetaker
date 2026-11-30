/** "12:05", "1:02:03" or "75" (seconds) → seconds; null when it isn't a time. Pure. */
export function parseClock(value: string): number | null {
  const v = value.trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(v)) return null;
  const parts = v.split(":").map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}
