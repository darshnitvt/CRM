import { format, parseISO } from "date-fns";
import { isoDate } from "./format";
/**
 * The date range a report covers.
 *
 * Day, week, month and year are offered because that is how the question is
 * actually asked ("what did we do last month?"), and custom is there for
 * everything else. Each one resolves to a plain from/to pair, so there is only
 * one thing for the report functions to understand.
 */
export type RangeKind = "day" | "week" | "month" | "year" | "custom";

/** The design's own words for the period control: Day, Week, Month, Year, Custom dates. */
export const RANGE_LABEL: Record<RangeKind, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
  custom: "Custom dates",
};


export { isoDate };

const iso = isoDate;

export function resolveRange(
  kind: RangeKind,
  anchor: string,
  customFrom: string,
  customTo: string,
): { from: string; to: string } {
  if (kind === "custom") {
    // Entered the wrong way round? Swap, rather than returning nothing.
    return customFrom <= customTo
      ? { from: customFrom, to: customTo }
      : { from: customTo, to: customFrom };
  }

  const d = new Date(`${anchor}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { from: anchor, to: anchor };

  if (kind === "day") return { from: anchor, to: anchor };

  if (kind === "week") {
    // Monday to Sunday: getDay() is 0 on Sunday, so shift it to 7.
    const day = d.getDay() === 0 ? 7 : d.getDay();
    const monday = new Date(d);
    monday.setDate(d.getDate() - (day - 1));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: iso(monday), to: iso(sunday) };
  }

  if (kind === "month") {
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: iso(first), to: iso(last) };
  }

  return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
}

/**
 * The period in words, as the design writes it on a report: "1 to 28 December
 * 2026", and the month or the year said only once when both ends share it.
 * This changes the wording of a range, never which days it covers.
 */
export function describeRange(from: string, to: string): string {
  try {
    const a = parseISO(from);
    const b = parseISO(to);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
      return from === to ? from : `${from} to ${to}`;
    }
    if (from === to) return format(a, "d MMMM yyyy");
    if (a.getFullYear() === b.getFullYear()) {
      if (a.getMonth() === b.getMonth()) {
        return `${format(a, "d")} to ${format(b, "d MMMM yyyy")}`;
      }
      return `${format(a, "d MMMM")} to ${format(b, "d MMMM yyyy")}`;
    }
    return `${format(a, "d MMMM yyyy")} to ${format(b, "d MMMM yyyy")}`;
  } catch {
    return from === to ? from : `${from} to ${to}`;
  }
}
