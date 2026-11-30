/** Stat tile: label · value · optional delta (signed, vs a named period). */
export function StatTile({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: string;
  delta?: { text: string; good: boolean } | null;
  /** Secondary line (e.g. a breakdown), muted. */
  hint?: string | null;
}) {
  return (
    <div className="ont-card rounded-2xl p-4">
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
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
