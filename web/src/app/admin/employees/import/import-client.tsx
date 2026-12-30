"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type EmployeeIngestResult } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { parseEmployeeFile, type ParsedEmployeeFile } from "@/lib/import/employees";

type Hotel = { id: string; hotel_code: string; name: string };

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
  const ready = parsed && parsed.rows.length > 0 && hotelId && !sending;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">The file</CardTitle>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            First row headers, one employee per row. <strong>Name</strong> is the only column that
            must be there; Phone, Email, Job title and Joined on are read when present and ignored
            when not. Common spellings are understood, so &quot;Staff name&quot;, &quot;Mobile&quot;
            and &quot;Designation&quot; all work.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button asChild variant="outline" size="sm">
            <a href="/employees_upload_template.csv" download>
              <Download /> Template
            </a>
          </Button>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hotel">Which hotel</Label>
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
              <p className="text-xs text-[var(--muted-foreground)]">
                Every employee in the file joins this hotel.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="file">The file</Label>
              <input
                id="file"
                ref={inputRef}
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls"
                onChange={onPick}
                className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-[var(--border)] file:bg-[var(--muted)] file:px-3 file:py-1.5 file:text-sm"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {parsed ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">
                {parsed.file.name}: {parsed.rows.length} to add
                {parsed.errors.length > 0 ? `, ${parsed.errors.length} to fix` : ""}
              </CardTitle>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                Nothing has been saved yet. Check the names, then add them
                {hotel ? ` to ${hotel.hotel_code}` : ""}.
              </p>
            </div>
            <Button onClick={send} disabled={!ready}>
              {sending ? <Loader2 className="animate-spin" /> : <Upload />}
              Add {parsed.rows.length} employee{parsed.rows.length === 1 ? "" : "s"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {parsed.skippedReason ? (
              <Alert>
                <AlertDescription>{parsed.skippedReason}</AlertDescription>
              </Alert>
            ) : null}

            {parsed.rows.length > 0 ? (
              <Table>
                <THead>
                  <TR>
                    <TH>Line</TH>
                    <TH>Name</TH>
                    <TH>Job title</TH>
                    <TH>Phone</TH>
                    <TH>Email</TH>
                    <TH>Joined</TH>
                  </TR>
                </THead>
                <TBody>
                  {parsed.rows.slice(0, 50).map(({ line, row }) => (
                    <TR key={line}>
                      <TD className="tabular text-[var(--muted-foreground)]">{line}</TD>
                      <TD className="font-medium">{row.full_name}</TD>
                      <TD>{row.job_title ?? "—"}</TD>
                      <TD>{row.phone ?? "—"}</TD>
                      <TD>{row.email ?? "—"}</TD>
                      <TD>{row.joined_on ?? "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : null}

            {parsed.rows.length > 50 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Showing the first 50 of {parsed.rows.length}. All of them will be added.
              </p>
            ) : null}

            {parsed.errors.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-[var(--destructive)]">
                  These rows will be left out
                </h3>
                <Table>
                  <THead>
                    <TR>
                      <TH>Line</TH>
                      <TH>Why</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {parsed.errors.map((e) => (
                      <TR key={`${e.line}-${e.reason}`}>
                        <TD className="tabular text-[var(--muted-foreground)]">{e.line}</TD>
                        <TD>{e.reason}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {result.rows_saved} added
              {result.rows_skipped > 0 ? `, ${result.rows_skipped} already here` : ""}
              {result.rows_failed > 0 ? `, ${result.rows_failed} failed` : ""}
            </CardTitle>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              New employees start as <strong>pending</strong>. Approve them on the{" "}
              <Link href="/admin/employees" className="text-[var(--primary)] hover:underline">
                employees screen
              </Link>{" "}
              before their hours can be recorded.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.added.length > 0 ? (
              <Table>
                <THead>
                  <TR>
                    <TH>CRM ID</TH>
                    <TH>Name</TH>
                  </TR>
                </THead>
                <TBody>
                  {result.added.map((a) => (
                    <TR key={a.employee_code}>
                      <TD className="tabular font-mono text-xs">{a.employee_code}</TD>
                      <TD>{a.full_name}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : null}

            {result.problems.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-[var(--destructive)]">Not added</h3>
                <ul className="space-y-1 text-sm">
                  {result.problems.map((p, i) => (
                    <li key={i} className="text-[var(--muted-foreground)]">
                      {String(p.row.full_name ?? "(no name)")}: {p.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
