"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, FolderOpen, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { parseFiles, type ParsedFile } from "@/lib/import/parse";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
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

/* The same stacking the Hours table uses: see hours-client.tsx. */
const STACK = [
  "max-[1121px]:[&_th]:px-1.5 max-[1121px]:[&_td]:px-1.5",
  "max-[1121px]:[&_th]:text-[13px] max-[1121px]:[&_td]:text-[13px]",
  "max-[621px]:[&_thead]:absolute max-[621px]:[&_thead]:[clip-path:inset(50%)]",
  "max-[621px]:[&_tr]:grid max-[621px]:[&_tr]:grid-cols-3 max-[621px]:[&_tr]:gap-2.5",
  "max-[621px]:[&_tr]:border-t max-[621px]:[&_tr]:border-[var(--line-table)]",
  "max-[621px]:[&_tr]:px-4 max-[621px]:[&_tr]:py-3.5",
  "max-[621px]:[&_td]:border-0 max-[621px]:[&_td]:p-0! max-[621px]:[&_td]:text-left",
  "max-[621px]:[&_th]:border-0 max-[621px]:[&_th]:p-0! max-[621px]:[&_th]:text-left",
  "max-[621px]:[&_tbody_th]:col-span-full",
].join(" ");

const L = [
  "max-[621px]:before:block max-[621px]:before:content-[attr(data-l)]",
  "max-[621px]:before:text-[13px] max-[621px]:before:font-normal",
  "max-[621px]:before:text-[var(--text-muted)]",
].join(" ");

const ROWH = "border-t border-[var(--line-table)] py-3 text-sm font-semibold text-[var(--black)]";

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
    <div className="flex flex-col gap-[22px]">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>The upload could not be completed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {phase === "done" && result ? (
        <Card className="p-[22px]">
          <CardTitle>Upload finished</CardTitle>
          <div className="mt-4 grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
            <Tile dark label="Rows saved" value={result.saved} note="Now in the hours list" />
            <Tile
              label="Rows not saved"
              value={result.failed}
              note={result.failed ? "Each one has a reason" : "Nothing was refused"}
            />
            <Tile label="Files skipped" value={result.skipped} note="Not a CSV or Excel file" />
            <Tile
              label="Files already loaded"
              value={result.duplicates}
              note="The same file cannot load twice"
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5 max-[621px]:[&>*]:flex-1">
            <Button onClick={reset}>
              <Upload />
              Upload more
            </Button>
            <Button variant="outline" onClick={() => (window.location.href = "/admin/hours")}>
              See the hours
            </Button>
          </div>
        </Card>
      ) : null}

      {phase === "pick" || phase === "checking" ? (
        <>
          {/* The design's .upload-panel: the one red panel on the screen. */}
          <Card
            className="on-dark flex flex-wrap items-center gap-x-5 gap-y-4 border-[var(--red)] bg-[var(--red)] p-[22px] text-[var(--surface)]"
          >
            <span
              aria-hidden
              className="grid size-[58px] flex-none place-items-center rounded-[18px] bg-[var(--surface)] text-[var(--red)]"
            >
              <Upload className="size-6" />
            </span>
            <div className="min-w-[200px] flex-1">
              <CardTitle>Hours, as a file or a folder</CardTitle>
              <p className="mt-1">
                CSV and Excel. Anything else in a folder is marked as skipped, and every file is
                checksummed so the same one cannot be loaded twice.
              </p>
            </div>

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

            <div className="flex flex-wrap gap-2.5 max-[621px]:w-full max-[621px]:[&>*]:flex-1">
              <Button
                className="border-[var(--black)] bg-[var(--black)] text-[var(--surface)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)]"
                onClick={() => fileInput.current?.click()}
                disabled={phase === "checking"}
              >
                {phase === "checking" ? <Loader2 className="animate-spin" /> : <Upload />}
                Choose files
              </Button>
              <Button
                className="border-[var(--surface)] bg-[var(--surface)] text-[var(--black)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)] hover:text-[var(--surface)]"
                onClick={() => folderInput.current?.click()}
                disabled={phase === "checking"}
              >
                <FolderOpen />
                Choose a folder
              </Button>
              <Button
                className="border-[var(--surface)] bg-[var(--surface)] text-[var(--black)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)] hover:text-[var(--surface)]"
                onClick={() => {
                  window.location.href = "/hours_upload_template.csv";
                }}
              >
                <Download />
                Template
              </Button>
            </div>
          </Card>

          <Card tone="grey" className="p-[22px]">
            <CardTitle>What a row needs</CardTitle>
            <p className="mt-3 text-[var(--text-soft)]">
              <code className="font-mono text-[13px]">employee</code>,{" "}
              <code className="font-mono text-[13px]">work_date</code>,{" "}
              <code className="font-mono text-[13px]">total_hours</code> or{" "}
              <code className="font-mono text-[13px]">total_minutes</code>,{" "}
              <code className="font-mono text-[13px]">approved_hours</code> or{" "}
              <code className="font-mono text-[13px]">approved_minutes</code>,{" "}
              <code className="font-mono text-[13px]">device_code</code>,{" "}
              <code className="font-mono text-[13px]">recording_id</code>.
            </p>
            <p className="mt-3 text-sm text-[var(--text-soft)]">
              Approved hours can never be more than recorded hours, and a locked month takes no
              rows at all.
            </p>
          </Card>
        </>
      ) : null}

      {phase === "preview" || phase === "saving" ? (
        <>
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 pt-[22px] pb-3 max-[621px]:px-4">
              <div>
                <CardTitle>Check before saving</CardTitle>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  {totals.rows} row{totals.rows === 1 ? "" : "s"} ready ({hours(totals.minutes)}{" "}
                  hours recorded)
                  {totals.errors > 0 ? `, ${totals.errors} will not be saved` : ""}.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 max-[621px]:w-full max-[621px]:[&>*]:flex-1">
                <Button variant="outline" onClick={reset} disabled={phase === "saving"}>
                  Start again
                </Button>
                <Button onClick={save} disabled={phase === "saving" || totals.rows === 0}>
                  {phase === "saving" ? <Loader2 className="animate-spin" /> : null}
                  Save {totals.rows} row{totals.rows === 1 ? "" : "s"}
                </Button>
              </div>
            </div>

            <Table className={STACK}>
              <THead>
                <TR>
                  <TH className="text-left">File</TH>
                  <TH>Rows ready</TH>
                  <TH>Rows with a problem</TH>
                  <TH>Result</TH>
                </TR>
              </THead>
              <TBody>
                {files.map((f) => (
                  <TR key={f.checksum + f.path}>
                    <TH scope="row" className={ROWH}>
                      <span className="flex items-center gap-2">
                        <FileSpreadsheet
                          className="size-4 shrink-0 text-[var(--text-muted)]"
                          aria-hidden
                        />
                        <span className="break-all">{f.path}</span>
                      </span>
                    </TH>
                    <TD data-l="Rows ready" className={L}>
                      {f.duplicate ? "—" : f.rows.length}
                    </TD>
                    <TD data-l="Rows with a problem" className={L}>
                      {f.duplicate ? "—" : f.errors.length}
                    </TD>
                    <TD data-l="Result" className={L}>
                      {f.duplicate ? (
                        <Badge variant="quiet">Already loaded</Badge>
                      ) : (
                        <>
                          <StatusBadge value={f.status} />
                          {f.skippedReason ? (
                            <span className="mt-1 block text-[13px] text-[var(--text-muted)]">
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
          </Card>

          {allErrors.length > 0 ? (
            <Card tone="attention" className="overflow-hidden">
              <div className="px-6 pt-[22px] pb-3 max-[621px]:px-4">
                <CardTitle>Rows that will not be saved ({allErrors.length})</CardTitle>
                <p className="mt-1 text-[13px] text-[var(--text-soft)]">
                  The rest of the rows are still saved. Each of these is kept in the error list with
                  its reason.
                </p>
              </div>
              <Table
                className={cn(STACK, "[&_td]:border-[var(--red-soft-line)]")}
              >
                <THead>
                  <TR>
                    <TH className="text-left">File</TH>
                    <TH>Line</TH>
                    <TH className="text-left">Reason</TH>
                  </TR>
                </THead>
                <TBody>
                  {allErrors.slice(0, 100).map((e, i) => (
                    <TR key={i} className="[&:hover>*]:bg-transparent">
                      <TH
                        scope="row"
                        className="border-t border-[var(--red-soft-line)] py-3 text-sm font-semibold break-all text-[var(--black)]"
                      >
                        {e.path}
                      </TH>
                      <TD data-l="Line" className={L}>
                        {e.line || "—"}
                      </TD>
                      <TD data-l="Reason" className={cn(L, "text-left max-[621px]:col-span-full")}>
                        <span className="block min-w-[210px] font-semibold whitespace-normal text-[var(--red-dark)] max-[621px]:min-w-0">
                          {e.reason}
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              {allErrors.length > 100 ? (
                <p className="px-6 py-3.5 max-[621px]:px-4 text-[13px] text-[var(--text-soft)]">
                  Showing the first 100.
                </p>
              ) : null}
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The design's .tiles: four figures, the first one on black. */
function Tile({
  label,
  value,
  note,
  dark,
}: {
  label: string;
  value: number;
  note?: string;
  dark?: boolean;
}) {
  const muted = dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]";
  return (
    <div
      className={cn(
        "rounded-[20px] border px-5 py-4 max-[621px]:px-3.5 max-[621px]:py-3.5",
        dark
          ? "border-[var(--black)] bg-[var(--black)] text-[var(--surface)]"
          : "border-[var(--line)] bg-[var(--surface)]",
      )}
    >
      <span className={cn("block text-[13px]", muted)}>{label}</span>
      <span className="tabular block font-display text-[28px] leading-[1.25] font-semibold tracking-[-0.02em] max-[621px]:text-[22px]">
        {value}
      </span>
      {note ? <span className={cn("block text-[13px]", muted)}>{note}</span> : null}
    </div>
  );
}
