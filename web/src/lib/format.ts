/**
 * The calendar date as the person sees it on their own clock, as YYYY-MM-DD.
 *
 * NOT toISOString(): that converts local midnight to UTC, so east of Greenwich
 * every date slides back a day. That matters twice over here - a "December"
 * report would run 30 Nov to 30 Dec, and a date read from a spreadsheet cell
 * would file the hours against the wrong day.
 */
export function isoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

import { format, parseISO } from "date-fns";

/**
 * Time is stored in minutes (design rule 7.1) and shown in hours.
 * Never round minutes into hours before a total is complete.
 */
export function hours(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  return (minutes / 60).toFixed(2);
}

export function hoursShort(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function money(amount: number | null | undefined, currency = "USD"): string {
  if (amount == null) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** Approval rate = approved hours / total hours x 100 (section 4.5). */
export function approvalRate(approved: number | null, total: number | null): number {
  if (!total) return 0;
  return ((approved ?? 0) / total) * 100;
}

export function percent(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value.toFixed(1)}%`;
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), "d MMM yyyy");
  } catch {
    return value;
  }
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), "d MMM yyyy, HH:mm");
  } catch {
    return value;
  }
}

export function monthLabel(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), "MMMM yyyy");
  } catch {
    return value;
  }
}

/** First day of a month, as the database stores period_month. */
export function monthStart(date: Date = new Date()): string {
  return format(new Date(date.getFullYear(), date.getMonth(), 1), "yyyy-MM-dd");
}

export function monthEnd(monthISO: string): string {
  const d = parseISO(monthISO);
  return format(new Date(d.getFullYear(), d.getMonth() + 1, 0), "yyyy-MM-dd");
}

export function addMonths(monthISO: string, delta: number): string {
  const d = parseISO(monthISO);
  return format(new Date(d.getFullYear(), d.getMonth() + delta, 1), "yyyy-MM-dd");
}

export function titleCase(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
