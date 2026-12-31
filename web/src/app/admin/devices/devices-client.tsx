"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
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
import { AssignDeviceDialog, NewDeviceDialog } from "./device-dialogs";
import { isoDate, shortDate, titleCase } from "@/lib/format";
import type { Device } from "@/lib/database.types";

type Assignment = {
  id: string;
  employee_id: string;
  starts_on: string;
  ends_on: string | null;
  employees: { employee_code: string; full_name: string } | null;
};

type Row = Device & {
  hotels: { hotel_code: string; name: string } | null;
  device_assignments: Assignment[];
};

const PAD = "px-[clamp(16px,2.4vw,24px)]";
const PAGE_SIZE = 25;

/*
  The design's .stack-on-phone. At 620px and under a wide row stops being a row:
  the device ID goes on top across the full width and the rest of the values
  fall into three labelled columns underneath, each label taken from the cell's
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
const STACK_WIDE = "max-[621px]:col-span-3";
const WIDE_ONLY = "max-[1121px]:hidden";

export function DevicesClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [find, setFind] = useState("");
  const [page, setPage] = useState(0);

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db.from("hotels").select("id, hotel_code, name").order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string }>;
  }, []);

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    let query = db
      .from("devices")
      .select(
        "*, hotels(hotel_code, name), device_assignments(id, employee_id, starts_on, ends_on, employees(employee_code, full_name))",
      )
      .order("device_code");
    if (hotelId) query = query.eq("hotel_id", hotelId);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, [hotelId]);

  async function endAssignment(assignmentId: string, deviceId: string) {
    const db = createClient();
    await db
      .from("device_assignments")
      .update({ ends_on: isoDate() })
      .eq("id", assignmentId);
    await db.from("devices").update({ status: "available" }).eq("id", deviceId);
    reload();
  }

  const rows = useMemo(() => {
    const all = data ?? [];
    const needle = find.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((d) => {
      const current = d.device_assignments?.find((a) => !a.ends_on);
      return [
        d.device_code,
        d.model,
        d.serial_number,
        d.hotels?.name,
        d.hotels?.hotel_code,
        current?.employees?.full_name,
        current?.employees?.employee_code,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [data, find]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  /** "24 devices: 21 assigned, 2 available, 1 faulty", from what is loaded. */
  const summary = useMemo(() => {
    const all = data ?? [];
    if (all.length === 0) return "No devices yet";
    const counts = new Map<string, number>();
    all.forEach((d) => counts.set(d.status, (counts.get(d.status) ?? 0) + 1));
    const parts = [...counts.entries()].map(
      ([state, n]) => `${n} ${titleCase(state).toLowerCase()}`,
    );
    return `${all.length} ${all.length === 1 ? "device" : "devices"}: ${parts.join(", ")}`;
  }, [data]);

  return (
    <>
      <PageHeader
        title="Devices"
        description={loading ? "Loading" : summary}
        actions={
          <NewDeviceDialog
            hotels={hotels.data ?? []}
            defaultHotelId={hotelId}
            onDone={reload}
          />
        }
      />

      {loading ? (
        <LoadingState label="Loading devices" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <div className="grid items-start gap-[22px] min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
          <Card className="min-w-0 overflow-hidden pb-0">
            <div
              className={cn(
                "mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-[22px]",
                PAD,
              )}
            >
              <CardTitle>Devices</CardTitle>
              <div className="flex flex-wrap items-end gap-3 max-[621px]:w-full">
                <div className="max-[621px]:flex-1 max-[621px]:basis-[130px]">
                  <Label htmlFor="dev-hotel" className="mb-1">
                    Hotel
                  </Label>
                  <Select
                    id="dev-hotel"
                    value={hotelId}
                    onChange={(e) => {
                      setHotelId(e.target.value);
                      setPage(0);
                    }}
                    className="w-[190px] max-[621px]:w-full"
                  >
                    <option value="">All hotels</option>
                    {(hotels.data ?? []).map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.hotel_code} — {h.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="max-[621px]:flex-1 max-[621px]:basis-[130px]">
                  <Label htmlFor="dev-find" className="mb-1">
                    Find
                  </Label>
                  <Input
                    id="dev-find"
                    type="search"
                    value={find}
                    onChange={(e) => {
                      setFind(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Device or employee ID"
                    className="w-[190px] max-[621px]:w-full"
                  />
                </div>
              </div>
            </div>

            <Table>
              <THead className="max-[621px]:sr-only">
                <TR>
                  <TH scope="col">Device</TH>
                  <TH scope="col" className={cn("text-left", WIDE_ONLY)}>
                    Hotel
                  </TH>
                  <TH scope="col" className="text-left">
                    Used by
                  </TH>
                  <TH scope="col">Since</TH>
                  <TH scope="col">Status</TH>
                  <TH scope="col">Change</TH>
                </TR>
              </THead>

              <TBody>
                {shown.length === 0 ? (
                  <TR>
                    <TD colSpan={6} className="py-10 text-center text-[var(--text-muted)]">
                      {(data ?? []).length === 0
                        ? "No devices for this hotel yet."
                        : "No device matches what you typed."}
                    </TD>
                  </TR>
                ) : (
                  shown.map((d) => {
                    const assignment = d.device_assignments?.find((a) => !a.ends_on);
                    return (
                      <TR key={d.id} className={STACK_ROW}>
                        <TH scope="row" className={cn("font-normal", STACK_NAME)}>
                          <span className="font-mono text-[13px] font-semibold">
                            {d.device_code}
                          </span>
                          {d.model || d.serial_number ? (
                            <span className="block text-[13px] font-normal text-[var(--text-muted)]">
                              {[d.model, d.serial_number].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </TH>

                        <TD
                          data-l="Hotel"
                          className={cn("text-left", WIDE_ONLY, STACK_CELL)}
                        >
                          {d.hotels?.name ?? "—"}
                        </TD>

                        <TD data-l="Used by" className={cn("text-left", STACK_CELL)}>
                          {assignment ? (
                            <>
                              {assignment.employees?.full_name}
                              <span className="block font-mono text-[13px] text-[var(--text-muted)]">
                                {assignment.employees?.employee_code}
                              </span>
                            </>
                          ) : (
                            <span className="text-[var(--text-muted)]">Nobody</span>
                          )}
                        </TD>

                        <TD data-l="Since" className={STACK_CELL}>
                          {assignment ? (
                            shortDate(assignment.starts_on)
                          ) : (
                            <span className="text-[var(--text-muted)]">Not in use</span>
                          )}
                        </TD>

                        <TD data-l="Status" className={STACK_CELL}>
                          <StatusBadge value={d.status} />
                        </TD>

                        <TD data-l="Change" className={cn(STACK_CELL, STACK_WIDE)}>
                          <span className="flex flex-wrap justify-end gap-2 max-[621px]:justify-stretch">
                            {assignment ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="max-[621px]:flex-1"
                                onClick={() => endAssignment(assignment.id, d.id)}
                              >
                                End use
                              </Button>
                            ) : (
                              <AssignDeviceDialog
                                device={{
                                  id: d.id,
                                  device_code: d.device_code,
                                  hotel_id: d.hotel_id,
                                }}
                                onDone={reload}
                              />
                            )}
                          </span>
                        </TD>
                      </TR>
                    );
                  })
                )}
              </TBody>
            </Table>

            <div
              className={cn(
                "mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[var(--line-table)] py-3.5 text-[14px] text-[var(--text-muted)]",
                PAD,
              )}
            >
              <span>
                Showing {shown.length} of {rows.length}
              </span>
              <span className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current >= pageCount - 1}
                  onClick={() => setPage(current + 1)}
                >
                  Next
                </Button>
              </span>
            </div>
          </Card>

          <div className="grid min-w-0 content-start gap-[22px]">
            <Card tone="attention" className="p-[22px]">
              <CardTitle className="mb-3">Assign a device</CardTitle>
              <p className="m-0 text-[var(--text-quiet)]">
                Use the Assign button on the device&rsquo;s own row. Only approved employees of
                that device&rsquo;s hotel can be chosen.
              </p>
              <p className="mt-3 mb-0 text-[14px] text-[var(--text-quiet)]">
                A device can be with one employee at a time. End the current use before it goes
                to somebody else.
              </p>
            </Card>

            <Card tone="grey" className="p-[22px]">
              <CardTitle className="mb-3">Add device</CardTitle>
              <p className="m-0 text-[var(--text-soft)]">
                The Device ID is made automatically from the hotel number.
              </p>
              <p className="mt-3 mb-0 text-[14px] text-[var(--text-soft)]">
                A device has an ID and no name, because the Minute app receives the ID.
              </p>
              <div className="mt-3.5">
                <NewDeviceDialog
                  hotels={hotels.data ?? []}
                  defaultHotelId={hotelId}
                  onDone={reload}
                  full
                />
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
