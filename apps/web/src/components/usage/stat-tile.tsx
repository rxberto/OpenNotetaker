/** Stat tile: label · value · optional delta (signed, vs a named period). */
export function StatTile({
  label,
  value,
  delta,
}: {
  label: string;
  value: string;
  delta?: { text: string; good: boolean } | null;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {delta && (
        <p
          className={
            delta.good
              ? "mt-1 text-xs text-emerald-700 dark:text-emerald-400"
              : "mt-1 text-xs text-red-700 dark:text-red-400"
          }
        >
          {delta.text}
        </p>
      )}
    </div>
  );
}
