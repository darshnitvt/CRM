import { SHARE } from "./theme";

/**
 * Where the money goes, ported from tvt-crm-ui/react/charts.tsx.
 *
 * Three shares only: what the hotels earn, what TVT keeps, what the partner
 * gets. The pie is one image with a worded summary; the list beside it repeats
 * every share in words, with its amount and its part of the total, so nothing
 * is told by colour alone.
 *
 * Amounts are passed in already formatted and are never recalculated here. A
 * percentage is only worked out when the page does not hand one over, and then
 * it is the share's part of the total of the three values shown.
 */
export type Share = {
  /** Picks the colour: the design gives each of the three a fixed one. */
  key: keyof typeof SHARE;
  label: string;
  /** What sets the size of the slice. */
  value: number;
  /** Already formatted, e.g. "$9,758.00". */
  amount: string;
  /** Already formatted, e.g. "91.7%". Worked out from the values when left out. */
  percent?: string;
};

export function SplitPie({ shares, summary }: { shares: Share[]; summary: string }) {
  const total = shares.reduce((a, s) => a + Math.max(0, s.value), 0);
  const parts = shares.filter((s) => s.value > 0);

  let turn = 0;
  const point = (t: number) => {
    const a = t * 2 * Math.PI - Math.PI / 2;
    return `${(110 + 100 * Math.cos(a)).toFixed(2)} ${(110 + 100 * Math.sin(a)).toFixed(2)}`;
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-[30px] gap-y-[18px]">
      <svg
        role="img"
        aria-label={summary}
        viewBox="0 0 220 220"
        className="size-[210px] flex-none"
      >
        {total === 0 ? (
          <circle cx="110" cy="110" r="99" fill="none" stroke="var(--line)" strokeWidth="2" />
        ) : null}
        {parts.length === 1 ? <circle cx="110" cy="110" r="100" fill={SHARE[parts[0].key]} /> : null}
        {parts.length > 1
          ? parts.map((s) => {
              const from = turn;
              const to = turn + s.value / total;
              turn = to;
              return (
                <path
                  key={s.key}
                  d={`M110 110L${point(from)}A100 100 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(to)}z`}
                  fill={SHARE[s.key]}
                  stroke="var(--block-grey)"
                  strokeWidth="2"
                />
              );
            })
          : null}
      </svg>

      <div className="min-w-0 flex-1 basis-[190px]">
        {shares.map((s) => (
          <div
            key={s.key}
            className="flex items-start justify-between gap-3 border-t border-[var(--line-table)] py-[11px]"
          >
            <span className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="size-3 flex-none rounded"
                style={{ background: SHARE[s.key] }}
              />
              {s.label}
            </span>
            <span className="text-right">
              <span className="block font-semibold tabular-nums">{s.amount}</span>
              <span className="block text-[13px] text-[var(--text-muted)] tabular-nums">
                {s.percent ?? `${total === 0 ? 0 : ((s.value / total) * 100).toFixed(1)}%`}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
