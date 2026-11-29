/** Backup files are named by local date: opennotetaker-AAAA-MM-DD.dump.enc (one per day). */
export const BACKUP_PREFIX = "opennotetaker-";
export const BACKUP_SUFFIX = ".dump.enc";
const NAME = /^opennotetaker-(\d{4}-\d{2}-\d{2})\.dump\.enc$/;

export const backupName = (date: string) => `${BACKUP_PREFIX}${date}${BACKUP_SUFFIX}`;
export const backupDate = (name: string) => NAME.exec(name)?.[1] ?? null;

/** Monday of the ISO week of a YYYY-MM-DD date (as YYYY-MM-DD). */
export function isoWeekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

/**
 * Grandfather-father rotation: keep the newest `daily` backups plus the newest backup of each of
 * the newest `weekly` weeks that have one. Everything else may be removed. Files that don't
 * follow the naming scheme are never selected for removal (they aren't ours).
 */
export function selectExpired(names: string[], daily = 14, weekly = 8): string[] {
  const dated = names
    .map((name) => ({ name, date: backupDate(name) }))
    .filter((b): b is { name: string; date: string } => b.date !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
  const keep = new Set(dated.slice(0, daily).map((b) => b.name));
  const weeks = new Set<string>();
  for (const b of dated) {
    const week = isoWeekStart(b.date);
    if (weeks.has(week)) continue;
    if (weeks.size >= weekly) break;
    weeks.add(week);
    keep.add(b.name);
  }
  return dated.filter((b) => !keep.has(b.name)).map((b) => b.name);
}
