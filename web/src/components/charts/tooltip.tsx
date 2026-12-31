"use client";

type TooltipEntry = {
  name?: string | number;
  value?: number | string;
  color?: string;
};

/**
 * Hover layer. Values wear text tokens; the colour swatch beside each one
 * carries the series identity.
 *
 * Recharts passes `active`, `payload` and `label` to a content component at
 * runtime, so they are declared here rather than taken from its exported props
 * type, which reads them from context.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  format?: (value: number, name: string) => string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
      <div className="mb-1 text-[13px] text-[var(--text-muted)]">{label}</div>
      <div className="space-y-0.5">
        {payload.map((entry) => (
          <div key={String(entry.name)} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-sm"
              style={{ background: entry.color }}
            />
            <span className="text-[var(--text-muted)]">{String(entry.name)}</span>
            <span className="tabular ml-auto font-semibold">
              {format
                ? format(Number(entry.value), String(entry.name))
                : Number(entry.value).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
