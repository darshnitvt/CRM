import { HOURS } from "./theme";

/**
 * Hours each day, ported from tvt-crm-ui/react/charts.tsx.
 *
 * One bar a day: approved at the bottom, not approved stacked on top, with a
 * 2px gap of the panel between the two parts. A weekend day is drawn lighter.
 * The whole drawing is one image with a worded summary, and the legend above
 * says which part is which - the colour alone never carries the meaning.
 */
export type Day = {
  label: string;
  recorded: number;
  approved: number;
  weekend: boolean;
};

const LEGEND = [
  { text: "Approved", colour: HOURS.approved },
  { text: "Approved, weekend", colour: HOURS.weekend },
  { text: "Not approved", colour: HOURS.notApproved },
];

export function DayBars({ days, summary }: { days: Day[]; summary: string }) {
  const max = Math.max(1, ...days.map((d) => d.recorded));
  const pct = (n: number) => `${((n / max) * 97).toFixed(1)}%`;

  return (
    <div className="flex flex-col gap-3">
      <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-[var(--text-muted)]">
        {LEGEND.map((l) => (
          <span key={l.text} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[3px]"
              style={{ background: l.colour }}
            />
            {l.text}
          </span>
        ))}
      </span>

      <div
        role="img"
        aria-label={summary}
        className="flex h-[196px] items-end gap-[2px] min-[621px]:gap-1 min-[1121px]:h-[255px] min-[1121px]:gap-[7px]"
      >
        {days.map((d) => (
          <div
            key={d.label}
            title={`${d.label}: ${d.approved} approved of ${d.recorded} hours`}
            className="flex h-full min-w-0 flex-1 flex-col justify-end gap-[2px]"
          >
            <i
              className="block rounded-[5px]"
              style={{
                height: pct(d.recorded - d.approved),
                background: HOURS.notApproved,
              }}
            />
            <i
              className="block rounded-[5px]"
              style={{
                height: pct(d.approved),
                background: d.weekend ? HOURS.weekend : HOURS.approved,
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
