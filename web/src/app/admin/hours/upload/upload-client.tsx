"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, FolderOpen, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { parseFiles, type ParsedFile } from "@/lib/import/parse";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { hours } from "@/lib/format";

type Phase = "pick" | "checking" | "preview" | "saving" | "done";

type SaveResult = {
  batchId: string;
  received: number;
  saved: number;
  failed: number;
  skipped: number;
  duplicates: number;
};

/** Files already loaded in full cannot be loaded again (rule 5.3). */
type Checked = ParsedFile & { duplicate: boolean };

export function UploadClient() {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("pick");
  const [files, setFiles] = useState<Checked[]>([]);
  const [source, setSource] = useState<"file" | "folder">("file");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SaveResult | null>(null);

  async function onPicked(list: FileList | null, picked: "file" | "folder") {
    if (!list || list.length === 0) return;
    setError(null);
    setSource(picked);
    setPhase("checking");

    try {
      const parsed = await parseFiles(Array.from(list));

      // Ask the database which checksums it already holds.
      const sums = parsed.map((p) => p.checksum);
      const db = createClient();
      const { data: seen } = await db
        .from("import_files")
        .select("checksum")
        .in("checksum", sums)
        .eq("status", "done");
      const seenSet = new Set((seen ?? []).map((r: { checksum: string }) => r.checksum));

      setFiles(parsed.map((p) => ({ ...p, duplicate: seenSet.has(p.checksum) })));
      setPhase("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("pick");
    }
  }

  async function save() {
    setPhase("saving");
    setError(null);
    const db = createClient();

    const toSave = files.filter((f) => !f.duplicate && f.status !== "skipped" && f.rows.length > 0);
    const folderName =
      source === "folder" ? files[0]?.path.split("/")[0] ?? "folder" : files.map((f) => f.path).join(", ");

    try {
      const batchId = await rpc.startImport(db, { source, name: folderName });

      let saved = 0;
      let failed = 0;
      let received = 0;

      for (const file of toSave) {
        received += file.rows.length + file.errors.length;

        // Keep the original in the private hour-files bucket (rule 5.3).
        const storagePath = `${batchId}/${file.path}`;
        const { error: uploadError } = await db.storage
          .from("hour-files")
          .upload(storagePath, file.file, { upsert: false });

        const { data: fileRow } = await db
          .from("import_files")
          .insert({
            batch_id: batchId,
            file_path: file.path,
            storage_path: uploadError ? null : storagePath,
            size_bytes: file.file.size,
            checksum: file.checksum,
            status: file.status,
            rows_received: file.rows.length + file.errors.length,
            rows_saved: 0,
            rows_failed: file.errors.length,
          })
          .select("id")
          .single();

        const fileId = (fileRow as { id: string } | null)?.id ?? null;

        // Rows that failed the local checks are logged with their reason.
        if (file.errors.length > 0) {
          await db.from("import_errors").insert(
            file.errors.map((e) => ({
              batch_id: batchId,
              file_id: fileId,
              payload: { line: e.line, ...e.payload },
              reason: e.reason,
            })),
          );
          failed += file.errors.length;
        }

        if (file.rows.length > 0) {
          const res = await rpc.ingestRecordings(db, {
            rows: file.rows.map((r) => r.row),
            batchId,
            fileId,
          });
          saved += res?.rows_saved ?? file.rows.length;
          failed += res?.rows_failed ?? 0;

          if (fileId) {
            await db
              .from("import_files")
              .update({ rows_saved: res?.rows_saved ?? file.rows.length })
              .eq("id", fileId);
          }
        }
      }

      // Skipped files are recorded too, so the folder upload is fully accounted for.
      const skipped = files.filter((f) => f.status === "skipped");
      if (skipped.length > 0) {
        await db.from("import_files").insert(
          skipped.map((f) => ({
            batch_id: batchId,
            file_path: f.path,
            checksum: f.checksum,
            size_bytes: f.file.size,
            status: "skipped" as const,
            rows_received: 0,
            rows_saved: 0,
            rows_failed: 0,
          })),
        );
      }

      await rpc.finishImport(db, batchId);

      setResult({
        batchId,
        received,
        saved,
        failed,
        skipped: skipped.length,
        duplicates: files.filter((f) => f.duplicate).length,
      });
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("preview");
    }
  }

  function reset() {
    setFiles([]);
    setResult(null);
    setError(null);
    setPhase("pick");
    if (fileInput.current) fileInput.current.value = "";
    if (folderInput.current) folderInput.current.value = "";
  }

  const totals = files.reduce(
    (acc, f) => ({
      rows: acc.rows + (f.duplicate ? 0 : f.rows.length),
      errors: acc.errors + (f.duplicate ? 0 : f.errors.length),
      minutes: acc.minutes + (f.duplicate ? 0 : f.rows.reduce((m, r) => m + r.row.total_minutes, 0)),
    }),
    { rows: 0, errors: 0, minutes: 0 },
  );

  const allErrors = files.flatMap((f) =>
    f.duplicate ? [] : f.errors.map((e) => ({ ...e, path: f.path })),
  );

  return (
    <div className="space-y-5">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>The upload could not be completed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {phase === "done" && result ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload finished</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Figure label="Rows saved" value={result.saved} tone="success" />
              <Figure label="Rows not saved" value={result.failed} tone={result.failed ? "warning" : undefined} />
              <Figure label="Files skipped" value={result.skipped} />
              <Figure label="Files already loaded" value={result.duplicates} />
            </div>
            <div className="flex gap-2">
              <Button onClick={reset}>Upload more</Button>
              <Button variant="outline" onClick={() => (window.location.href = "/admin/hours")}>
                See the hours
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {phase === "pick" || phase === "checking" ? (
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-col items-start gap-4">
              <p className="text-sm text-[var(--muted-foreground)]">
                Accepted: CSV and Excel. The upload is for hours, not videos. Any other file in a
                folder is marked as skipped. Each file is checksummed, so the same file cannot be
                loaded twice.
              </p>

              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls"
                  className="hidden"
                  onChange={(e) => onPicked(e.target.files, "file")}
                />
                <input
                  ref={folderInput}
                  type="file"
                  multiple
                  // Non-standard folder picker, supported in Chrome and Edge.
                  {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
                  className="hidden"
                  onChange={(e) => onPicked(e.target.files, "folder")}
                />

                <Button onClick={() => fileInput.current?.click()} disabled={phase === "checking"}>
                  {phase === "checking" ? <Loader2 className="animate-spin" /> : <Upload />}
                  Choose files
                </Button>
                <Button
                  variant="outline"
                  onClick={() => folderInput.current?.click()}
                  disabled={phase === "checking"}
                >
                  <FolderOpen />
                  Choose a folder
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    window.location.href = "/hours_upload_template.csv";
                  }}
                >
                  <Download />
                  Template
                </Button>
              </div>

              <div className="text-xs text-[var(--muted-foreground)]">
                Columns: <code>employee</code>, <code>work_date</code>,{" "}
                <code>total_hours</code> or <code>total_minutes</code>,{" "}
                <code>approved_hours</code> or <code>approved_minutes</code>,{" "}
                <code>device_code</code>, <code>recording_id</code>.
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {phase === "preview" || phase === "saving" ? (
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-base">Check before saving</CardTitle>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                  {totals.rows} row{totals.rows === 1 ? "" : "s"} ready ({hours(totals.minutes)} hours
                  recorded){totals.errors > 0 ? `, ${totals.errors} will not be saved` : ""}.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={reset} disabled={phase === "saving"}>
                  Start again
                </Button>
                <Button onClick={save} disabled={phase === "saving" || totals.rows === 0}>
                  {phase === "saving" ? <Loader2 className="animate-spin" /> : null}
                  Save {totals.rows} row{totals.rows === 1 ? "" : "s"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <THead>
                  <TR>
                    <TH>File</TH>
                    <TH>Rows ready</TH>
                    <TH>Rows with a problem</TH>
                    <TH>Result</TH>
                  </TR>
                </THead>
                <TBody>
                  {files.map((f) => (
                    <TR key={f.checksum + f.path}>
                      <TD>
                        <span className="flex items-center gap-2">
                          <FileSpreadsheet
                            className="size-4 shrink-0 text-[var(--muted-foreground)]"
                            aria-hidden
                          />
                          <span className="break-all text-xs">{f.path}</span>
                        </span>
                      </TD>
                      <TD className="tabular">{f.duplicate ? "—" : f.rows.length}</TD>
                      <TD className="tabular">{f.duplicate ? "—" : f.errors.length}</TD>
                      <TD>
                        {f.duplicate ? (
                          <Badge variant="outline">Already loaded</Badge>
                        ) : (
                          <>
                            <StatusBadge value={f.status} />
                            {f.skippedReason ? (
                              <span className="mt-1 block text-xs text-[var(--muted-foreground)]">
                                {f.skippedReason}
                              </span>
                            ) : null}
                          </>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>

          {allErrors.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Rows that will not be saved ({allErrors.length})
                </CardTitle>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                  The rest of the rows are still saved. Each of these is kept in the error list
                  with its reason.
                </p>
              </CardHeader>
              <CardContent>
                <Table>
                  <THead>
                    <TR>
                      <TH>File</TH>
                      <TH>Line</TH>
                      <TH>Reason</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {allErrors.slice(0, 100).map((e, i) => (
                      <TR key={i}>
                        <TD className="break-all text-xs">{e.path}</TD>
                        <TD className="tabular">{e.line || "—"}</TD>
                        <TD className="text-[var(--destructive)]">{e.reason}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                {allErrors.length > 100 ? (
                  <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                    Showing the first 100.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Figure({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "success" | "warning";
}) {
  const color =
    tone === "success"
      ? "text-[var(--success)]"
      : tone === "warning"
        ? "text-[var(--warning-foreground)]"
        : "";
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-[var(--muted-foreground)]">{label}</div>
      <div className={`tabular mt-1 text-xl font-semibold ${color}`}>{value}</div>
    </div>
  );
}
