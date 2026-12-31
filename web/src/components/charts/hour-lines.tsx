import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HOTEL_LINES } from "./theme";

/**
 * The signature graphic on the Dashboard, ported from
 * tvt-crm-ui/react/hour-lines.tsx and given the design's .hour-lines rules as
 * utility classes, since the app has no app.css.
 *
 * It draws what it is handed and works out no money. The only arithmetic here
 * is the geometry of the bands: each band is as wide as that source's share of
 * the total of `value`, on one scale for all of them.
 */
export type HourSource = {
  id: string;
  name: string;
  initials: string;
  /** What sets the band width. Pass the figure the card is about. */
  value: number;
  /** Already formatted, e.g. "588 h". */
  hours: string;
  /** Already formatted, e.g. "$2,940.00". */
  amount: string;
};

/** At most six rows: five largest, then one "Others". */
const MAX_ROWS = 6;

/** One band per source. A band's width is that source's share of the total. */
function linePaths(
  values: number[],
  length: number,
  across: number,
  spread: number,
  gap: number,
  vertical: boolean,
) {
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return [];
  const shown = values.filter((v) => v > 0).length;
  let at = (length - spread - gap * (shown - 1)) / 2;
  const f = (n: number) => n.toFixed(1);
  return values.map((v, i) => {
    if (v <= 0) return null;
    const w = (v / total) * spread;
    const a1 = at,
      a2 = at + w;
    const mid = (length / values.length) * (i + 0.5);
    const b1 = mid - w / 2,
      b2 = mid + w / 2;
    at = a2 + gap;
    return vertical
      ? `M${f(a1)} 0C${f(a1)} 55 ${f(b1)} 45 ${f(b1)} ${across}H${f(b2)}C${f(b2)} 45 ${f(a2)} 55 ${f(a2)} 0z`
      : `M0 ${f(a1)}C150 ${f(a1)} 130 ${f(b1)} ${across} ${f(b1)}V${f(b2)}C130 ${f(b2)} 150 ${f(a2)} 0 ${f(a2)}z`;
  });
}

/**
 * Six rows is the limit the design draws. Past that the five largest keep their
 * own row and the rest are gathered into one.
 *
 * Only `value` is added up, because only `value` is a number here: `hours` and
 * `amount` arrive already formatted and are never parsed back or re-totalled.
 * A page that wants a worded total on the Others row should build that row
 * itself, from its own data, and pass six sources.
 */
function collapse(sources: HourSource[]): HourSource[] {
  if (sources.length <= MAX_ROWS) return sources;
  const sorted = [...sources].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(MAX_ROWS - 1);
  return [
    ...sorted.slice(0, MAX_ROWS - 1),
    {
      id: "others",
      name: "Others",
      initials: `+${rest.length}`,
      value: rest.reduce((a, s) => a + s.value, 0),
      hours: `${rest.length} more`,
      amount: "",
    },
  ];
}

export function HourLines({
  label,
  card,
  sources,
}: {
  label: string;
  /** The content of the dark card on the left. */
  card: ReactNode;
  sources: HourSource[];
}) {
  const rows = collapse(sources);
  const values = rows.map((s) => s.value);

  return (
    <section
      aria-label={label}
      className={cn(
        "grid grid-cols-1 rounded-[32px] bg-[var(--hour-lines-ground)] p-[14px]",
        "min-[901px]:grid-cols-[minmax(0,1.12fr)_minmax(90px,0.8fr)_minmax(0,1.08fr)] min-[901px]:p-[22px]",
      )}
    >
      <div
        className={cn(
          "flex flex-col gap-[22px] rounded-[24px] bg-[var(--black)] px-5 py-[22px] text-[var(--surface)]",
          "min-[621px]:px-7 min-[621px]:py-[26px] min-[901px]:h-[372px]",
          "[&_.muted]:text-[var(--on-black-muted)]",
        )}
      >
        {card}
      </div>

      {/* The rows below say the same thing in words, so the drawing is decoration. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 300 372"
        preserveAspectRatio="none"
        className="hidden h-[372px] w-full min-[901px]:block"
      >
        {linePaths(values, 372, 300, 150, 3, false).map(
          (d, i) => d && <path key={rows[i].id} d={d} fill={HOTEL_LINES[i]} />,
        )}
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 600 100"
        preserveAspectRatio="none"
        className="block h-[84px] w-full min-[901px]:hidden"
      >
        {linePaths(values, 600, 100, 250, 4, true).map(
          (d, i) => d && <path key={rows[i].id} d={d} fill={HOTEL_LINES[i]} />,
        )}
      </svg>

      <ul
        className={cn(
          "m-0 grid list-none auto-cols-fr grid-flow-col gap-1 p-0",
          "min-[621px]:gap-2",
          "min-[901px]:h-[372px] min-[901px]:auto-rows-fr min-[901px]:grid-flow-row min-[901px]:gap-0",
        )}
      >
        {rows.map((s) => (
          <li
            key={s.id}
            className={cn(
              "flex min-w-0 flex-col items-center gap-1.5 rounded-[16px] bg-[var(--surface)] px-1 py-3 text-center",
              "min-[901px]:my-[5px] min-[901px]:flex-row min-[901px]:items-center min-[901px]:gap-3",
              "min-[901px]:py-0 min-[901px]:pl-3 min-[901px]:pr-[18px] min-[901px]:text-left",
            )}
          >
            <InitialsTile text={s.initials} />
            <span className="flex min-w-0 flex-1 flex-col items-center leading-[1.35] min-[901px]:items-start">
              <span className="hidden max-w-full truncate font-semibold min-[901px]:block">
                {s.name}
              </span>
              <span className="text-[13px] text-[var(--text-muted)]">{s.hours}</span>
            </span>
            <span className="hidden font-semibold tabular-nums min-[901px]:block">{s.amount}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Two letters for a hotel or an employee. Never used in the report for Niyojan. */
export function InitialsTile({ text, className }: { text: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "display grid size-9 flex-none place-items-center rounded-xl text-[13px] tracking-normal",
        "bg-[var(--chip-normal)] text-[var(--chip-normal-text)]",
        className,
      )}
    >
      {text}
    </span>
  );
}
