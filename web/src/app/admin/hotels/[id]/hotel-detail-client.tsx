"use client";

import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { rpc, type FinancialRow, type HotelAmountRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SetRateDialog } from "./set-rate-dialog";
import { CopyCodeButton, HotelCodeDialog } from "./hotel-code-dialog";
import { FinanceSettings } from "./finance-settings";
import {
  hours,
  monthEnd,
  monthLabel,
  monthStart,
  money,
  percent,
  shortDate,
} from "@/lib/format";
import type { Hotel, HotelOwner, HourlyRate, HotelStatus } from "@/lib/database.types";

type Bundle = {
  hotel: Hotel;
  owners: HotelOwner[];
  rates: HourlyRate[];
  employees: number;
  devices: number;
};

/** This month's hours and money for this one hotel, both from the database. */
type MonthFigures = {
  amounts: HotelAmountRow | null;
  split: FinancialRow | null;
};

const PAD = "px-[clamp(16px,2.4vw,24px)]";

const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-x-3 max-[621px]:gap-y-2.5 " +
  "max-[621px]:border-t max-[621px]:border-[var(--line-table)] max-[621px]:px-4 max-[621px]:py-3.5";
const STACK_NAME =
  "max-[621px]:col-span-3 max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left!";
const STACK_CELL =
  "max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left! " +
  "max-[621px]:before:block max-[621px]:before:text-[13px] max-[621px]:before:font-normal " +
  "max-[621px]:before:text-[var(--text-muted)] max-[621px]:before:content-[attr(data-l)]";

/** One of the four figures the design puts in a row above the panels. */
function Tile({
  label,
  value,
  note,
  dark = false,
}: {
  label: string;
  value: React.ReactNode;
  note: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <Card tone={dark ? "dark" : "surface"} className="rounded-[20px] px-5 py-4">
      <span className={cn("block text-[13px]", dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]")}>
        {label}
      </span>
      <span className="block font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] min-[621px]:text-[28px]">
        {value}
      </span>
      <span className={cn("block text-[13px]", dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]")}>
        {note}
      </span>
    </Card>
  );
}

/** One line of the design's "what this month gives" list: name, working, figure. */
function Split({
  label,
  note,
  value,
}: {
  label: string;
  note: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-[var(--line-table)] py-2.5">
      <dt className="min-w-0">
        {label}
        <span className="block text-[13px] text-[var(--text-soft)]">{note}</span>
      </dt>
      <dd className="tabular m-0 flex-none font-semibold">{value}</dd>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-[var(--text-muted)]">{label}</dt>
      <dd className="m-0 mt-0.5 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function HotelDetailClient({ hotelId }: { hotelId: string }) {
  const { data, error, loading, reload } = useAsync<Bundle>(async () => {
    const db = createClient();

    const [hotelRes, ownersRes, ratesRes, empRes, devRes] = await Promise.all([
      db.from("hotels").select("*").eq("id", hotelId).single(),
      db.from("hotel_owners").select("*").eq("hotel_id", hotelId).order("is_primary", { ascending: false }),
      db
        .from("hourly_rates")
        .select("*")
        .eq("hotel_id", hotelId)
        .is("employee_id", null)
        .order("effective_from", { ascending: false }),
      db.from("employees").select("id", { count: "exact", head: true }).eq("hotel_id", hotelId),
      db.from("devices").select("id", { count: "exact", head: true }).eq("hotel_id", hotelId),
    ]);

    if (hotelRes.error) throw new Error(hotelRes.error.message);

    return {
      hotel: hotelRes.data as Hotel,
      owners: (ownersRes.data ?? []) as HotelOwner[],
      rates: (ratesRes.data ?? []) as HourlyRate[],
      employees: empRes.count ?? 0,
      devices: devRes.count ?? 0,
    };
  }, [hotelId]);

  const month = monthStart();

  /*
    This month's hours, amount and split, all worked out by the database:
    hotel_amounts knows which dated rate applied, and financial_analysis knows
    the fee and the commission. Nothing here is multiplied in the browser.
  */
  const figures = useAsync<MonthFigures>(async () => {
    const db = createClient();
    const to = monthEnd(month);
    const [amountRows, splitRows] = await Promise.all([
      rpc.hotelAmounts(db, { from: month, to }),
      rpc.financialAnalysis(db, { from: month, to, hotelId }),
    ]);
    return {
      amounts: amountRows.find((r) => r.hotel_id === hotelId) ?? null,
      split: splitRows.find((r) => r.hotel_id === hotelId) ?? null,
    };
  }, [hotelId, month]);

  async function changeStatus(status: HotelStatus) {
    const db = createClient();
    await db.from("hotels").update({ status }).eq("id", hotelId);
    reload();
  }

  if (loading) return <LoadingState label="Loading hotel" />;
  if (error) return <ErrorState error={error} />;
  if (!data) return null;

  const { hotel, owners, rates, employees, devices } = data;
  const currentRate = rates.find((r) => !r.effective_to);
  const owner = owners.find((o) => o.is_primary) ?? owners[0];
  const thisMonth = figures.data?.amounts ?? null;
  const split = figures.data?.split ?? null;
  // One hotel, one currency; the figures carry their own, the record is the fallback.
  const currency = thisMonth?.currency ?? split?.currency ?? hotel.currency;
  const address =
    [hotel.address_line, hotel.city, hotel.state, hotel.postal_code, hotel.country]
      .filter(Boolean)
      .join(", ") || "Not given";

  return (
    <>
      <PageHeader
        title={hotel.name}
        description={[hotel.hotel_code, hotel.city].filter(Boolean).join(", ")}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/hotels">All hotels</Link>
          </Button>
        }
      />

      {hotel.status !== "active" ? (
        <Alert variant="warning" className="mb-[22px]">
          <AlertDescription>
            This hotel is {hotel.status}. All of its logins are blocked.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="mb-[22px] grid grid-cols-2 gap-2.5 min-[901px]:grid-cols-4 min-[621px]:gap-3.5">
        <Tile
          dark
          label={`${monthLabel(month)} so far`}
          value={
            figures.loading
              ? "…"
              : thisMonth
                ? money(Number(thisMonth.amount), currency)
                : "—"
          }
          note={thisMonth ? "Estimate until the month is locked" : "Nothing recorded yet"}
        />
        <Tile
          label="Approved hours"
          value={figures.loading ? "…" : thisMonth ? hours(thisMonth.approved_minutes) : "—"}
          note={thisMonth ? `of ${hours(thisMonth.total_minutes)} recorded` : "No hours this month"}
        />
        <Tile
          label="On the Minute app"
          value={hotel.minute_app_users ?? "—"}
          note={
            hotel.employee_count == null
              ? "Not given"
              : `of ${hotel.employee_count} employees`
          }
        />
        <Tile label="Device IDs" value={devices} note="Added for this hotel" />
      </div>

      <div className="grid items-start gap-[22px] min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-[22px]">
          <Card className="p-[22px]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <CardTitle>Details</CardTitle>
              <StatusBadge value={hotel.status} />
            </div>

            <dl className="m-0 grid grid-cols-2 gap-x-5 gap-y-4 min-[621px]:grid-cols-3">
              <Fact label="Hotel ID">
                <span className="font-mono tracking-[0.04em]">{hotel.hotel_code}</span>
              </Fact>
              <Fact label="Owner">{owner?.full_name ?? "Not recorded"}</Fact>
              <Fact label="Phone">{owner?.phone || hotel.phone || "Not given"}</Fact>
              <Fact label="Email">
                <span className="font-mono text-[13px]">
                  {owner?.email || hotel.email || "Not given"}
                </span>
              </Fact>
              <Fact label="Address">{address}</Fact>
              <Fact label="Joined">{shortDate(hotel.onboarded_on)}</Fact>
              <Fact label="Currency">{hotel.currency}</Fact>
            </dl>

            {owners.length > 1 ? (
              <p className="mt-4 text-[14px] text-[var(--text-muted)]">
                Other owners on file: {owners.filter((o) => o !== owner).map((o) => o.full_name).join(", ")}
              </p>
            ) : null}

            {/*
              The ID is given out by the database the moment the hotel is saved;
              these two buttons are the only way it ever changes afterwards.
            */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <HotelCodeDialog hotelId={hotel.id} code={hotel.hotel_code} onDone={reload} />
              <CopyCodeButton code={hotel.hotel_code} />
            </div>

            <div className="mt-[18px] max-w-[260px]">
              <Label htmlFor="hotel-status" className="mb-1">
                Status
              </Label>
              <Select
                id="hotel-status"
                value={hotel.status}
                onChange={(e) => changeStatus(e.target.value as HotelStatus)}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
          </Card>

          <Card className="p-[22px]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <CardTitle>Hourly rate</CardTitle>
            </div>
            <p className="m-0">
              What the CRM pays this hotel for one approved hour. Now:{" "}
              <strong>
                {currentRate ? money(currentRate.hourly_rate, hotel.currency) : "not set"}
              </strong>
            </p>
            <div className="mt-4">
              <SetRateDialog
                hotelId={hotel.id}
                label="Set new rate"
                onDone={reload}
                full
              />
            </div>
            <p className="mt-3 mb-0 text-[14px] text-[var(--text-muted)]">
              An employee with an own rate keeps that rate.
            </p>
          </Card>

          <Card className="overflow-hidden pb-0">
            <div className={cn("mb-3 pt-[22px]", PAD)}>
              <CardTitle>Rates over time</CardTitle>
            </div>
            {rates.length === 0 ? (
              <p className={cn("pb-[22px] text-[var(--text-muted)]", PAD)}>
                No rate set yet. Hours cannot be turned into an amount until there is one.
              </p>
            ) : (
              <Table>
                <THead className="max-[621px]:sr-only">
                  <TR>
                    <TH scope="col">Rate / hour</TH>
                    <TH scope="col">From</TH>
                    <TH scope="col">To</TH>
                    <TH scope="col" className="text-left">
                      For
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  {rates.map((r) => (
                    <TR key={r.id} className={STACK_ROW}>
                      <TH scope="row" className={STACK_NAME}>
                        {money(r.hourly_rate, hotel.currency)}
                      </TH>
                      <TD data-l="From" className={STACK_CELL}>
                        {shortDate(r.effective_from)}
                      </TD>
                      <TD data-l="To" className={STACK_CELL}>
                        {r.effective_to ? (
                          shortDate(r.effective_to)
                        ) : (
                          <span className="text-[var(--text-muted)]">Today</span>
                        )}
                      </TD>
                      <TD data-l="For" className={cn("text-left", STACK_CELL)}>
                        Whole hotel
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>

        <div className="grid min-w-0 content-start gap-[22px]">
          <FinanceSettings
            hotelId={hotel.id}
            feePct={Number(hotel.tvt_fee_pct ?? 0)}
            onDone={reload}
          />

          <Card tone="grey" className="p-[22px]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <CardTitle>What {monthLabel(month)} gives</CardTitle>
              <Badge variant="quiet">Estimate</Badge>
            </div>

            {figures.loading ? (
              <p className="m-0 text-[var(--text-soft)]">Working out this month&hellip;</p>
            ) : figures.error ? (
              <p className="m-0 text-[var(--text-soft)]">
                This month&rsquo;s figures could not be loaded.
              </p>
            ) : !split ? (
              <p className="m-0 text-[var(--text-soft)]">
                Nothing has been recorded for this hotel this month.
              </p>
            ) : (
              <dl className="m-0">
                <Split
                  label="Hotel earns"
                  note={`${
                    thisMonth
                      ? hours(thisMonth.approved_minutes)
                      : Number(split.approved_hours).toFixed(2)
                  } approved hours${
                    thisMonth?.hourly_rate != null
                      ? ` x ${money(thisMonth.hourly_rate, currency)}`
                      : ""
                  }`}
                  value={money(Number(split.hotel_amount), currency)}
                />
                <Split
                  label="TVT fee"
                  note={`${percent(Number(split.tvt_fee_pct))} of ${money(
                    Number(split.hotel_amount),
                    currency,
                  )}`}
                  value={money(Number(split.tvt_fee), currency)}
                />
                <Split
                  label="Referral partner"
                  note={
                    split.partner_name
                      ? `${split.partner_name} · ${percent(
                          Number(split.commission_pct),
                        )} of ${money(Number(split.hotel_amount), currency)}`
                      : "No partner on this hotel"
                  }
                  value={money(Number(split.partner_commission), currency)}
                />
                <Split
                  label="TVT keeps"
                  note="Fee less commission"
                  value={money(Number(split.tvt_net), currency)}
                />
              </dl>
            )}

            <p className="mt-3 mb-0 text-[14px] text-[var(--text-soft)]">
              Every figure here is worked out in the database, in this hotel&rsquo;s own
              currency.
            </p>
          </Card>

          <Card tone="grey" className="p-[22px]">
            <CardTitle className="mb-3">This hotel elsewhere</CardTitle>
            <div className="grid gap-2.5">
              <Button asChild variant="outline" className="w-full">
                <Link href={`/admin/employees?hotel=${hotel.id}`}>
                  Employees ({employees})
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link href={`/admin/devices?hotel=${hotel.id}`}>Devices ({devices})</Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link href={`/admin/amounts?hotel=${hotel.id}`}>Amounts</Link>
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
