"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type EmployeeIngestResult } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { parseEmployeeFile, type ParsedEmployeeFile } from "@/lib/import/employees";

type Hotel = { id: string; hotel_code: string; name: string };

/** One line of the file as the check table shows it. */
type Checked = {
  line: number;
  name: string;
  job: string;
  ready: boolean;
  reason: string | null;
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
const STACK_WIDE = "max-[621px]:col-span-3";

/** Reads a cell out of a rejected line without trusting its shape. */
function cell(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (value == null) return "";
  return String(value).trim();
}

export function EmployeeImportClient() {
  const [hotelId, setHotelId] = React.useState("");
  const [parsed, setParsed] = React.useState<ParsedEmployeeFile | null>(null);
  const [result, setResult] = React.useState<EmployeeIngestResult | null>(null);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const hotels = useAsync<Hotel[]>(async () => {
    const { data, error: e } = await createClient()
      .from("hotels")
      .select("id, hotel_code, name")
      .eq("status", "active")
      .order("hotel_no");
    if (e) throw new Error(e.message);
    return (data ?? []) as Hotel[];
  }, []);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setResult(null);
    setError(null);
    setParsed(file ? await parseEmployeeFile(file) : null);
  }

  async function send() {
    if (!parsed || !hotelId) return;
    setSending(true);
    setError(null);
    try {
      const res = await rpc.ingestEmployees(
        createClient(),
        hotelId,
        parsed.rows.map((r) => r.row),
      );
      setResult(res);
      setParsed(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  const hotel = (hotels.data ?? []).find((h) => h.id === hotelId);
  const ready = Boolean(parsed && parsed.rows.length > 0 && hotelId && !sending);

  /* Every line of the file in its own order, taken and not taken together. */
  const checked: Checked[] = React.useMemo(() => {
    if (!parsed) return [];
    const taken: Checked[] = parsed.rows.map(({ line, row }) => ({
      line,
      name: row.full_name,
      job: row.job_title ?? "",
      ready: true,
      reason: null,
    }));
    const left: Checked[] = parsed.errors.map((e) => ({
      line: e.line,
      name: cell(e.payload, "full_name"),
      job: cell(e.payload, "job_title"),
      ready: false,
      reason: e.reason,
    }));
    return [...taken, ...left].sort((a, b) => a.line - b.line);
  }, [parsed]);

  return (
    <>
      <PageHeader
        title="Import employees"
        description={
          parsed
            ? `${parsed.file.name}: ${parsed.rows.length} ready, ${parsed.errors.length} cannot be taken`
            : "One CSV or Excel file per hotel. The CRM IDs are made here, not read from the file."
        }
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/employees">All employees</Link>
          </Button>
        }
      />

      {error ? (
        <Alert variant="destructive" className="mb-[22px]">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-[22px] min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-[22px]">
          {parsed ? (
            <Card className="overflow-hidden pb-0">
              <div
                className={cn(
                  "mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-[22px]",
                  PAD,
                )}
              >
                <CardTitle>Check before you import</CardTitle>
                <span className="text-[13px] text-[var(--text-muted)]">{parsed.file.name}</span>
              </div>

              {parsed.skippedReason ? (
                <div className={cn("pb-3", PAD)}>
                  <Alert variant="info">
                    <AlertDescription>{parsed.skippedReason}</AlertDescription>
                  </Alert>
                </div>
              ) : null}

              <Table>
                <THead className="max-[621px]:sr-only">
                  <TR>
                    <TH scope="col">Line</TH>
                    <TH scope="col" className="text-left">
                      Name
                    </TH>
                    <TH scope="col" className="text-left">
                      Job
                    </TH>
                    <TH scope="col">Result</TH>
                    <TH scope="col" className="text-left">
                      Reason
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  {checked.slice(0, 50).map((c) => (
                    <TR key={`${c.line}-${c.ready ? "ok" : "no"}`} className={STACK_ROW}>
                      <TH scope="row" className={STACK_NAME}>
                        Line {c.line}
                      </TH>
                      <TD data-l="Name" className={cn("text-left", STACK_CELL)}>
                        {c.name || <span className="text-[var(--text-muted)]">Empty</span>}
                      </TD>
                      <TD data-l="Job" className={cn("text-left", STACK_CELL)}>
                        {c.job || <span className="text-[var(--text-muted)]">—</span>}
                      </TD>
                      <TD data-l="Result" className={STACK_CELL}>
                        <Badge variant={c.ready ? "normal" : "attention"}>
                          {c.ready ? "Ready" : "Not taken"}
                        </Badge>
                      </TD>
                      <TD
                        data-l="Reason"
                        className={cn(
                          "text-left whitespace-normal",
                          STACK_CELL,
                          STACK_WIDE,
                        )}
                      >
                        {c.reason ? (
                          <span className="font-semibold text-[var(--red-dark)]">{c.reason}</span>
                        ) : (
                          <span className="text-[var(--text-muted)]">None</span>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>

              {checked.length > 50 ? (
                <p className={cn("pt-3 text-[14px] text-[var(--text-muted)]", PAD)}>
                  Showing the first 50 of {checked.length} lines. Every ready line is imported.
                </p>
              ) : null}

              <div
                className={cn(
                  "mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[var(--line-table)] py-3.5",
                  PAD,
                )}
              >
                <span className="text-[14px] text-[var(--text-muted)]">
                  {parsed.rows.length} {parsed.rows.length === 1 ? "line is" : "lines are"} ready,{" "}
                  {parsed.errors.length} cannot be taken.
                  {hotelId ? "" : " Choose a hotel first."}
                </span>
                <Button onClick={send} disabled={!ready} className="max-[621px]:w-full">
                  {sending ? <Loader2 className="animate-spin" /> : <Check aria-hidden />}
                  Import {parsed.rows.length}{" "}
                  {parsed.rows.length === 1 ? "employee" : "employees"}
                  {hotel ? ` to ${hotel.hotel_code}` : ""}
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="p-[22px]">
              <CardTitle className="mb-3">The file</CardTitle>
              <p className="m-0 text-[var(--text-soft)]">
                First row headers, one employee per row. <strong>Name</strong> is the only column
                that must be there; Phone, Email, Job title and Joined on are read when present
                and ignored when not. Common spellings are understood, so &quot;Staff name&quot;,
                &quot;Mobile&quot; and &quot;Designation&quot; all work.
              </p>
              <p className="mt-3 mb-0 text-[14px] text-[var(--text-muted)]">
                Nothing is saved until you have seen every line and its reason.
              </p>
            </Card>
          )}

          {result ? (
            <Card className="overflow-hidden pb-0">
              <div className={cn("mb-3 pt-[22px]", PAD)}>
                <CardTitle>
                  {result.rows_saved} added
                  {result.rows_skipped > 0 ? `, ${result.rows_skipped} already here` : ""}
                  {result.rows_failed > 0 ? `, ${result.rows_failed} failed` : ""}
                </CardTitle>
                <p className="mt-1 mb-0 text-[14px] text-[var(--text-muted)]">
                  New employees start as <strong>waiting for approval</strong>. Approve them on
                  the{" "}
                  <Link href="/admin/employees">employees screen</Link> before their hours can be
                  recorded.
                </p>
              </div>

              {result.added.length > 0 ? (
                <Table>
                  <THead className="max-[621px]:sr-only">
                    <TR>
                      <TH scope="col">CRM ID</TH>
                      <TH scope="col" className="text-left">
                        Name
                      </TH>
                    </TR>
                  </THead>
                  <TBody>
                    {result.added.map((a) => (
                      <TR key={a.employee_code} className={STACK_ROW}>
                        <TH
                          scope="row"
                          className={cn("font-mono text-[13px]", STACK_NAME)}
                        >
                          {a.employee_code}
                        </TH>
                        <TD data-l="Name" className={cn("text-left", STACK_CELL)}>
                          {a.full_name}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : null}

              {result.problems.length > 0 ? (
                <div className={cn("pt-3 pb-[22px]", PAD)}>
                  <h3 className="mb-2 text-[15px] font-semibold text-[var(--red-dark)]">
                    Not added
                  </h3>
                  <ul className="m-0 grid list-none gap-1 p-0 text-[14px] text-[var(--text-muted)]">
                    {result.problems.map((p, i) => (
                      <li key={i}>
                        {String(p.row.full_name ?? "(no name)")}: {p.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="pb-[22px]" />
              )}
            </Card>
          ) : null}
        </div>

        <Card tone="grey" className="p-[22px]">
          <CardTitle className="mb-3">Add many at once</CardTitle>

          <div className="grid gap-3.5">
            <div>
              <Label htmlFor="hotel" className="mb-1">
                Hotel
              </Label>
              <Select
                id="hotel"
                value={hotelId}
                onChange={(e) => setHotelId(e.target.value)}
                disabled={hotels.loading}
              >
                <option value="">Choose a hotel</option>
                {(hotels.data ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hotel_code} — {h.name}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-[14px] text-[var(--text-soft)]">
                Every employee in the file joins this hotel.
              </p>
            </div>

            <input
              id="file"
              ref={inputRef}
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls"
              onChange={onPick}
              tabIndex={-1}
              aria-hidden
              className="sr-only"
            />

            <div className="grid gap-2.5">
              <Button onClick={() => inputRef.current?.click()}>
                <FileSpreadsheet aria-hidden />
                Choose spreadsheet
              </Button>
              <Button asChild variant="outline">
                <a href="/employees_upload_template.csv" download>
                  <Download aria-hidden />
                  Download template
                </a>
              </Button>
            </div>

            {parsed ? (
              <p className="m-0 flex items-center gap-2 text-[14px] text-[var(--text-soft)]">
                <Upload className="size-4 flex-none" aria-hidden />
                <span className="[overflow-wrap:anywhere]">{parsed.file.name}</span>
              </p>
            ) : null}
          </div>

          <p className="mt-3 mb-0 text-[14px] text-[var(--text-soft)]">
            You see every line and its reason before anything is saved.
          </p>
        </Card>
      </div>
    </>
  );
}
