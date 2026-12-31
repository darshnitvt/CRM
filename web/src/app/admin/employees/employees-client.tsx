"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Download, Upload, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SetRateDialog } from "@/app/admin/hotels/[id]/set-rate-dialog";
import { money, shortDate } from "@/lib/format";
import type { Employee, EmployeeStatus } from "@/lib/database.types";

type Row = Employee & {
  hotels: { hotel_code: string; name: string; currency: string } | null;
  rate: number | null;
  /** Set only when this employee has a rate of their own, not the hotel's. */
  ownRate: number | null;
};

const PAD = "px-[clamp(16px,2.4vw,24px)]";

/*
  The design's .stack-on-phone. At 620px and under a wide row stops being a row:
  the name goes on top across the full width and the rest of the values fall
  into three labelled columns underneath, each label taken from the cell's
  data-l. Above 620px it is an ordinary table that scrolls inside its panel.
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
/** An actions cell takes the whole width once the row has become a block. */
const STACK_WIDE = "max-[621px]:col-span-3";
const WIDE_ONLY = "max-[1121px]:hidden";

const STATUS_LABEL: Record<EmployeeStatus, string> = {
  pending: "waiting for approval",
  active: "active",
  inactive: "inactive",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

function NameCell({ employee }: { employee: Row }) {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden
        className="grid size-9 flex-none place-items-center rounded-xl bg-[var(--chip-normal)] font-display text-[13px] font-semibold text-[var(--chip-normal-text)]"
      >
        {initials(employee.full_name)}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{employee.full_name}</span>
        <span className="block text-[13px] text-[var(--text-muted)]">
          {employee.employee_code}
        </span>
      </span>
    </span>
  );
}

export function EmployeesClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [status, setStatus] = useState<"" | EmployeeStatus>("");
  const [find, setFind] = useState("");

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return data ?? [];
  }, []);

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();

    let query = db
      .from("employees")
      .select("*, hotels(hotel_code, name, currency)")
      .order("employee_code");
    if (hotelId) query = query.eq("hotel_id", hotelId);
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as Row[];

    // Today's rate per employee comes from employee_rates, one call per hotel.
    const hotelIds = [...new Set(rows.map((r) => r.hotel_id))];
    const rateMap = new Map<string, { rate: number | null; own: number | null }>();
    await Promise.all(
      hotelIds.map(async (id) => {
        const rates = await rpc.employeeRates(db, id);
        rates.forEach((r) =>
          rateMap.set(r.employee_id, { rate: r.hourly_rate, own: r.own_rate }),
        );
      }),
    );

    return rows.map((r) => ({
      ...r,
      rate: rateMap.get(r.id)?.rate ?? null,
      ownRate: rateMap.get(r.id)?.own ?? null,
    }));
  }, [hotelId, status]);

  /**
   * Ends this employee's own rate from today, so they go back to the hotel's.
   * Past months keep what they were paid at: clear_hourly_rate closes the rate
   * off rather than deleting it.
   */
  async function applyHotelRate(employeeId: string, hotelId: string) {
    try {
      await rpc.clearHourlyRate(createClient(), { hotelId, employeeId });
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  async function setEmployeeStatus(id: string, next: EmployeeStatus) {
    const db = createClient();
    const { error } = await db.from("employees").update({ status: next }).eq("id", id);
    if (error) alert(error.message);
    reload();
  }

  const rows = useMemo(() => {
    const all = data ?? [];
    const needle = find.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((e) =>
      [e.full_name, e.employee_code, e.job_title]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle)),
    );
  }, [data, find]);

  const waiting = rows.filter((e) => e.status === "pending");

  /** The design groups the list by hotel, one panel each. */
  const byHotel = useMemo(() => {
    const groups: { key: string; name: string; rows: Row[] }[] = [];
    const index = new Map<string, number>();
    for (const row of rows) {
      const key = row.hotel_id;
      if (!index.has(key)) {
        index.set(key, groups.length);
        groups.push({
          key,
          name: row.hotels?.name ?? row.hotels?.hotel_code ?? "Hotel",
          rows: [],
        });
      }
      groups[index.get(key)!].rows.push(row);
    }
    return groups;
  }, [rows]);

  const total = data?.length ?? 0;
  const pending = (data ?? []).filter((e) => e.status === "pending").length;
  const description = loading
    ? "Loading"
    : status
      ? `${total} ${STATUS_LABEL[status]}`
      : `${total} ${total === 1 ? "employee" : "employees"}, ${pending} waiting for your approval`;

  return (
    <>
      <PageHeader
        title="Employees"
        description={description}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/employees/import">
              <Upload aria-hidden />
              Import
            </Link>
          </Button>
        }
      />

      {loading ? (
        <LoadingState label="Loading employees" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <div className="grid gap-[22px]">
          {waiting.length > 0 ? (
            <Card tone="attention" className="overflow-hidden pb-0">
              <div className={cn("mb-3 pt-[22px]", PAD)}>
                <CardTitle>Waiting for approval</CardTitle>
                <p className="mt-1 mb-0 text-[14px] text-[var(--text-quiet)]">
                  Hours cannot be matched to an employee until they are approved.
                </p>
              </div>
              <Table>
                <THead className="max-[621px]:sr-only">
                  <TR>
                    <TH scope="col">Employee</TH>
                    <TH scope="col" className="text-left">
                      Hotel
                    </TH>
                    <TH scope="col" className="text-left">
                      Job
                    </TH>
                    <TH scope="col">Rate / hour</TH>
                    <TH scope="col">Decision</TH>
                  </TR>
                </THead>
                <TBody>
                  {waiting.map((e) => (
                    <TR key={e.id} className={STACK_ROW}>
                      <TH
                        scope="row"
                        className={cn("border-[var(--red-soft-line)] font-normal", STACK_NAME)}
                      >
                        <NameCell employee={e} />
                      </TH>
                      <TD
                        data-l="Hotel"
                        className={cn("border-[var(--red-soft-line)] text-left", STACK_CELL)}
                      >
                        {e.hotels?.name ?? "—"}
                      </TD>
                      <TD
                        data-l="Job"
                        className={cn("border-[var(--red-soft-line)] text-left", STACK_CELL)}
                      >
                        {e.job_title || "—"}
                      </TD>
                      <TD
                        data-l="Rate / hour"
                        className={cn("tabular border-[var(--red-soft-line)]", STACK_CELL)}
                      >
                        {e.rate == null ? (
                          <span className="text-[var(--text-quiet)]">No rate set</span>
                        ) : (
                          money(e.rate, e.hotels?.currency ?? "USD")
                        )}
                      </TD>
                      <TD
                        data-l="Decision"
                        className={cn("border-[var(--red-soft-line)]", STACK_CELL, STACK_WIDE)}
                      >
                        <span className="flex flex-wrap justify-end gap-2 max-[621px]:justify-stretch">
                          <Button
                            size="sm"
                            variant="outline"
                            className="max-[621px]:flex-1"
                            onClick={() => setEmployeeStatus(e.id, "inactive")}
                          >
                            <X aria-hidden /> Deactivate
                          </Button>
                          <Button
                            size="sm"
                            className="max-[621px]:flex-1"
                            onClick={() => setEmployeeStatus(e.id, "active")}
                          >
                            <Check aria-hidden /> Approve
                          </Button>
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div
              role="group"
              aria-label="Status"
              className="flex w-fit flex-wrap gap-1 rounded-[24px] bg-[var(--ground-grey)] p-1 max-[621px]:w-full"
            >
              {(
                [
                  ["", "All"],
                  ["pending", "Waiting"],
                  ["active", "Active"],
                  ["inactive", "Inactive"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value || "all"}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className={cn(
                    "min-h-11 rounded-[20px] border-0 px-4 font-semibold max-[621px]:flex-1",
                    status === value
                      ? "bg-[var(--black)] text-[var(--surface)]"
                      : "bg-transparent text-[var(--text-soft)] hover:bg-[var(--block-grey)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-end gap-3 max-[621px]:w-full">
              <div className="max-[621px]:flex-1 max-[621px]:basis-[130px]">
                <Label htmlFor="emp-hotel" className="mb-1">
                  Hotel
                </Label>
                <Select
                  id="emp-hotel"
                  value={hotelId}
                  onChange={(e) => setHotelId(e.target.value)}
                  className="w-[190px] max-[621px]:w-full"
                >
                  <option value="">All hotels</option>
                  {(hotels.data ?? []).map((h: { id: string; hotel_code: string; name: string }) => (
                    <option key={h.id} value={h.id}>
                      {h.hotel_code} — {h.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="max-[621px]:flex-1 max-[621px]:basis-[130px]">
                <Label htmlFor="emp-find" className="mb-1">
                  Find
                </Label>
                <Input
                  id="emp-find"
                  type="search"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  placeholder="Name or ID"
                  className="w-[190px] max-[621px]:w-full"
                />
              </div>
            </div>
          </div>

          {byHotel.length === 0 ? (
            <Card className="p-[22px] text-[var(--text-muted)]">
              No employee matches these filters.
            </Card>
          ) : (
            byHotel.map((group) => (
              <Card key={group.key} className="overflow-hidden pb-0">
                <div
                  className={cn(
                    "mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-[22px]",
                    PAD,
                  )}
                >
                  <CardTitle>{group.name}</CardTitle>
                  <span className="text-[13px] text-[var(--text-muted)]">
                    {group.rows.length} {group.rows.length === 1 ? "employee" : "employees"}
                  </span>
                </div>

                <Table>
                  <THead className="max-[621px]:sr-only">
                    <TR>
                      <TH scope="col">Employee</TH>
                      <TH scope="col" className="text-left">
                        Job
                      </TH>
                      <TH scope="col" className={WIDE_ONLY}>
                        Joined
                      </TH>
                      <TH scope="col">Rate / hour</TH>
                      <TH scope="col" className="text-left">
                        Rate from
                      </TH>
                      <TH scope="col">Status</TH>
                      <TH scope="col">Change</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {group.rows.map((e) => (
                      <TR key={e.id} className={STACK_ROW}>
                        <TH scope="row" className={cn("font-normal", STACK_NAME)}>
                          <NameCell employee={e} />
                        </TH>
                        <TD data-l="Job" className={cn("text-left", STACK_CELL)}>
                          {e.job_title || "—"}
                        </TD>
                        <TD data-l="Joined" className={cn(WIDE_ONLY, STACK_CELL)}>
                          {shortDate(e.joined_on)}
                        </TD>
                        <TD data-l="Rate / hour" className={cn("tabular", STACK_CELL)}>
                          {e.rate == null ? (
                            <span className="text-[var(--text-muted)]">No rate set</span>
                          ) : (
                            money(e.rate, e.hotels?.currency ?? "USD")
                          )}
                        </TD>
                        <TD data-l="Rate from" className={cn("text-left", STACK_CELL)}>
                          <span className="text-[var(--text-muted)]">
                            {e.ownRate == null ? "Hotel" : "Own rate"}
                          </span>
                        </TD>
                        <TD data-l="Status" className={STACK_CELL}>
                          <StatusBadge value={e.status} />
                        </TD>
                        <TD data-l="Change" className={cn(STACK_CELL, STACK_WIDE)}>
                          <span className="flex flex-wrap justify-end gap-2 max-[621px]:justify-stretch">
                            {e.status === "pending" ? (
                              <Button
                                size="sm"
                                className="max-[621px]:flex-1"
                                onClick={() => setEmployeeStatus(e.id, "active")}
                              >
                                <Check aria-hidden /> Approve
                              </Button>
                            ) : null}
                            {e.status === "active" ? (
                              <>
                                <SetRateDialog
                                  hotelId={e.hotel_id}
                                  employeeId={e.id}
                                  label={e.ownRate == null ? "Set own rate" : "Change own rate"}
                                  onDone={reload}
                                />
                                {e.ownRate != null ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="max-[621px]:flex-1"
                                    onClick={() => applyHotelRate(e.id, e.hotel_id)}
                                  >
                                    Use hotel rate
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="max-[621px]:flex-1"
                                  onClick={() => setEmployeeStatus(e.id, "inactive")}
                                >
                                  <X aria-hidden /> Deactivate
                                </Button>
                              </>
                            ) : null}
                            {e.status === "inactive" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="max-[621px]:flex-1"
                                onClick={() => setEmployeeStatus(e.id, "active")}
                              >
                                Reactivate
                              </Button>
                            ) : null}
                          </span>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </Card>
            ))
          )}

          <Card tone="grey" className="p-[22px]">
            <CardTitle className="mb-3">Add many at once</CardTitle>
            <p className="m-0 text-[var(--text-soft)]">
              One CSV or Excel file per hotel. You see every line and its reason before anything
              is saved.
            </p>
            <div className="mt-3.5 grid gap-2.5 min-[621px]:w-fit min-[621px]:grid-flow-col">
              <Button asChild>
                <Link href="/admin/employees/import">
                  <Upload aria-hidden />
                  Choose spreadsheet
                </Link>
              </Button>
              <Button asChild variant="outline">
                <a href="/employees_upload_template.csv" download>
                  <Download aria-hidden />
                  Download template
                </a>
              </Button>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
