"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Camera, FileText, Receipt } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type HotelAmountRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { NewHotelDialog } from "./new-hotel-dialog";
import { monthEnd, monthLabel, monthStart, money, percent, shortDate } from "@/lib/format";
import type { Hotel } from "@/lib/database.types";

type Row = Pick<
  Hotel,
  | "id"
  | "hotel_code"
  | "name"
  | "city"
  | "country"
  | "currency"
  | "onboarded_on"
  | "status"
  | "login_email"
  | "employee_count"
  | "minute_app_users"
  | "tvt_fee_pct"
>;

/*
  The design's panel padding: 16px on a phone, growing to 24px on a wide
  screen. A flush panel repeats it on its head and its foot so the table rules
  can run the full width.
*/
const PAD = "px-[clamp(16px,2.4vw,24px)]";

/*
  The design's .stack-on-phone. Under 621px a wide row stops being a row: the
  name goes on top across the full width and the rest of the values fall into
  three labelled columns underneath, each label taken from the cell's data-l.
  Above that it is an ordinary table that scrolls inside its panel.
*/
const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-x-3 max-[621px]:gap-y-2.5 " +
  "max-[621px]:border-t max-[621px]:border-[var(--line-table)] max-[621px]:px-4 max-[621px]:py-3.5";
const STACK_NAME =
  "max-[621px]:col-span-3 max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left!";
const STACK_CELL =
  "max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left! " +
  "max-[621px]:before:block max-[621px]:before:text-[13px] max-[621px]:before:font-normal " +
  "max-[621px]:before:text-[var(--text-muted)] max-[621px]:before:content-[attr(data-l)]";
/** Columns the design drops once the panel is narrower than 1121px. */
const WIDE_ONLY = "max-[1121px]:hidden";
/** A total row has nothing to say in these columns; on a phone it says nothing. */
const EMPTY_FOOT = "max-[621px]:hidden";

/** The two-letter tile the design puts in front of a hotel's name. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function HotelsClient() {
  const [find, setFind] = useState("");

  const month = monthStart();

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select(
        "id, hotel_code, name, city, country, currency, onboarded_on, status, login_email, employee_count, minute_app_users, tvt_fee_pct",
      )
      .order("hotel_no", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Row[];
  }, []);

  /*
    The rate in force this month, per hotel. It is the database's own figure:
    hotel_amounts works out which dated rate applies, which the browser must
    never try to do for itself.
  */
  const amounts = useAsync<HotelAmountRow[]>(
    () => rpc.hotelAmounts(createClient(), { from: month, to: monthEnd(month) }),
    [month],
  );

  const rateByHotel = useMemo(() => {
    const map = new Map<string, HotelAmountRow>();
    (amounts.data ?? []).forEach((r) => map.set(r.hotel_id, r));
    return map;
  }, [amounts.data]);

  const rows = useMemo(() => {
    const all = data ?? [];
    const needle = find.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((h) =>
      [h.name, h.hotel_code, h.city, h.country]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle)),
    );
  }, [data, find]);

  /*
    Counts of people add up across hotels; money does not, because these hotels
    are not all on one currency. The total row therefore sums the two head
    counts and says nothing about rates or fees.
  */
  const totals = rows.reduce(
    (a, h) => ({
      employees: a.employees + (h.employee_count ?? 0),
      minuteApp: a.minuteApp + (h.minute_app_users ?? 0),
    }),
    { employees: 0, minuteApp: 0 },
  );

  const count = data?.length ?? 0;

  return (
    <>
      <PageHeader
        title="Hotels"
        description={loading ? "Loading" : `${count} ${count === 1 ? "hotel" : "hotels"}`}
        actions={<NewHotelDialog onCreated={reload} />}
      />

      {loading ? (
        <LoadingState label="Loading hotels" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <div className="grid gap-[22px]">
          <Card className="overflow-hidden">
            <div
              className={cn(
                "mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-[22px]",
                PAD,
              )}
            >
              <div className="min-w-0">
                <CardTitle>All hotels</CardTitle>
                <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                  Rate in force in {monthLabel(month)}
                </p>
              </div>
              <div className="max-[621px]:w-full">
                <Label htmlFor="find-hotel">Find</Label>
                <Input
                  id="find-hotel"
                  type="search"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  placeholder="Name, ID or city"
                  className="mt-1 w-[190px] max-[621px]:w-full"
                />
              </div>
            </div>

            <Table>
              <THead className="max-[621px]:sr-only">
                <TR>
                  <TH scope="col">Hotel</TH>
                  <TH scope="col" className="text-left">
                    City
                  </TH>
                  <TH scope="col" className={cn("text-left", WIDE_ONLY)}>
                    Country
                  </TH>
                  <TH scope="col" className={WIDE_ONLY}>
                    Joined
                  </TH>
                  <TH scope="col">Employees</TH>
                  <TH scope="col">On Minute app</TH>
                  <TH scope="col">Rate / hour</TH>
                  <TH scope="col">TVT fee</TH>
                  <TH scope="col">Status</TH>
                </TR>
              </THead>

              <TBody>
                {rows.length === 0 ? (
                  <TR>
                    <TD colSpan={9} className="py-10 text-center text-[var(--text-muted)]">
                      {count === 0
                        ? "No hotels yet. Add the first one to create its Hotel ID."
                        : "No hotel matches what you typed."}
                    </TD>
                  </TR>
                ) : (
                  rows.map((h) => {
                    const rate = rateByHotel.get(h.id)?.hourly_rate ?? null;
                    const fee = Number(h.tvt_fee_pct ?? 0);
                    return (
                      <TR key={h.id} className={STACK_ROW}>
                        <TH scope="row" className={cn("font-normal", STACK_NAME)}>
                          <Link
                            href={`/admin/hotels/${h.id}`}
                            className="flex items-center gap-3 text-[var(--black)] hover:text-[var(--red-hover)]"
                          >
                            <span
                              aria-hidden
                              className="grid size-9 flex-none place-items-center rounded-xl bg-[var(--chip-normal)] font-display text-[13px] font-semibold text-[var(--chip-normal-text)]"
                            >
                              {initials(h.name)}
                            </span>
                            <span className="min-w-0">
                              <span className="block font-semibold">{h.name}</span>
                              <span className="block text-[13px] font-normal text-[var(--text-muted)]">
                                {h.hotel_code}
                              </span>
                            </span>
                          </Link>
                        </TH>

                        <TD data-l="City" className={cn("text-left", STACK_CELL)}>
                          {h.city || <span className="text-[var(--text-muted)]">Not given</span>}
                        </TD>
                        <TD data-l="Country" className={cn("text-left", WIDE_ONLY, STACK_CELL)}>
                          {h.country || (
                            <span className="text-[var(--text-muted)]">Not given</span>
                          )}
                        </TD>
                        <TD data-l="Joined" className={cn(WIDE_ONLY, STACK_CELL)}>
                          {shortDate(h.onboarded_on)}
                        </TD>

                        <TD data-l="Employees" className={STACK_CELL}>
                          {h.employee_count ?? <span className="text-[var(--text-muted)]">—</span>}
                        </TD>
                        <TD data-l="On Minute app" className={STACK_CELL}>
                          {h.minute_app_users ?? (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </TD>

                        <TD data-l="Rate / hour" className={STACK_CELL}>
                          {amounts.loading ? (
                            <span className="text-[var(--text-muted)]">…</span>
                          ) : rate == null ? (
                            <span className="text-[var(--text-muted)]">Not set</span>
                          ) : (
                            money(rate, h.currency)
                          )}
                        </TD>
                        <TD data-l="TVT fee" className={STACK_CELL}>
                          <span className={fee === 0 ? "text-[var(--text-muted)]" : undefined}>
                            {percent(fee)}
                          </span>
                        </TD>

                        <TD data-l="Status" className={STACK_CELL}>
                          <StatusBadge value={h.status} />
                        </TD>
                      </TR>
                    );
                  })
                )}
              </TBody>

              {rows.length > 0 ? (
                <TFoot>
                  <TR className={cn(STACK_ROW, "max-[621px]:bg-[var(--surface-total)]")}>
                    <TH
                      scope="row"
                      className={cn("bg-[var(--surface-total)]", STACK_NAME)}
                    >
                      {rows.length} {rows.length === 1 ? "hotel" : "hotels"}
                    </TH>
                    <TD className={cn("text-left", EMPTY_FOOT)} />
                    <TD className={cn("text-left", WIDE_ONLY, EMPTY_FOOT)} />
                    <TD className={cn(WIDE_ONLY, EMPTY_FOOT)} />
                    <TD data-l="Employees" className={STACK_CELL}>
                      {totals.employees}
                    </TD>
                    <TD data-l="On Minute app" className={STACK_CELL}>
                      {totals.minuteApp}
                    </TD>
                    <TD className={EMPTY_FOOT} />
                    <TD className={EMPTY_FOOT} />
                    <TD className={EMPTY_FOOT} />
                  </TR>
                </TFoot>
              ) : null}
            </Table>

            <p
              className={cn(
                "border-t border-[var(--line-table)] py-3.5 text-sm text-[var(--text-muted)]",
                PAD,
              )}
            >
              Employees and Minute app are the numbers recorded for each hotel. Rates are each
              hotel&rsquo;s own currency, so they are never added together.
              {amounts.error ? " The rates could not be loaded." : ""}
            </p>
          </Card>

          <div className="grid items-start gap-[22px] min-[1121px]:grid-cols-2">
            <Card tone="grey" className="p-[22px]">
              <CardTitle className="mb-3">After you add a hotel</CardTitle>
              <ul className="m-0 list-none p-0">
                <li className="flex items-start gap-3 border-t border-[var(--line-table)] py-2.5">
                  <BadgeCheck className="mt-0.5 size-[18px] flex-none" aria-hidden />
                  <span>
                    The Hotel ID is made automatically, for example{" "}
                    <span className="font-mono text-[13px]">TVT-SERY-2501</span>
                  </span>
                </li>
                <li className="flex items-start gap-3 border-t border-[var(--line-table)] py-2.5">
                  <Receipt className="mt-0.5 size-[18px] flex-none" aria-hidden />
                  <span>Open the hotel to set its hourly rate, TVT fee and referral partner</span>
                </li>
                <li className="flex items-start gap-3 border-t border-[var(--line-table)] py-2.5">
                  <Camera className="mt-0.5 size-[18px] flex-none" aria-hidden />
                  <span>Add one device ID for each employee on the Minute app</span>
                </li>
              </ul>
            </Card>

            <Card tone="attention" className="p-[22px]">
              <CardTitle className="mb-3">No hotel login</CardTitle>
              <p className="m-0">Hotels do not sign in. You send each hotel its report file.</p>
              <Button asChild className="mt-4 w-full">
                <Link href="/admin/reports">
                  <FileText aria-hidden />
                  Open Reports
                </Link>
              </Button>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
