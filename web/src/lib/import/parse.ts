import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { IngestRow } from "@/lib/api/rpc";
import { isoDate } from "@/lib/format";

/**
 * Reads the upload files described in section 5.
 *
 * Accepted columns (5.1):
 *   employee          TVT-SERY-EMP01, or the employee's login email  required
 *   work_date         2026-12-15                                    required
 *   total_hours or total_minutes                                    required
 *   approved_hours or approved_minutes                              needed before locking
 *   device_code       TVT-SERY-DEV01                                optional
 *   recording_id      ID from the Minute app                        optional
 *
 * A row without a recording_id is the total for that employee and day.
 */

export const ACCEPTED_EXTENSIONS = [".csv", ".tsv", ".txt", ".xlsx", ".xlsm", ".xls"];

export type ParsedRow = {
  /** 1-based row number inside the file, counting the header. */
  line: number;
  row: IngestRow;
};

export type RowError = {
  line: number;
  reason: string;
  payload: Record<string, unknown>;
};

export type ParsedFile = {
  file: File;
  /** Path inside a picked folder, or just the name. */
  path: string;
  checksum: string;
  rows: ParsedRow[];
  errors: RowError[];
  status: "done" | "partial" | "failed" | "skipped";
  skippedReason?: string;
};

const HEADER_ALIASES: Record<string, string> = {
  employee: "employee",
  employee_code: "employee",
  employeeid: "employee",
  employee_id: "employee",
  email: "employee",
  login_email: "employee",
  work_date: "work_date",
  date: "work_date",
  workdate: "work_date",
  total_hours: "total_hours",
  hours: "total_hours",
  total_minutes: "total_minutes",
  minutes: "total_minutes",
  approved_hours: "approved_hours",
  approved_minutes: "approved_minutes",
  device_code: "device_code",
  device: "device_code",
  recording_id: "recording_id",
  recording: "recording_id",
};

function normaliseKey(key: string): string | null {
  const k = key.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return HEADER_ALIASES[k] ?? null;
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i).toLowerCase();
}

/** SHA-256 of the file, so the same file is not loaded twice (rule 5.3). */
export async function checksumOf(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toMinutes(
  raw: Record<string, unknown>,
  hoursKey: string,
  minutesKey: string,
): number | null | undefined {
  const minutes = raw[minutesKey];
  if (minutes !== undefined && minutes !== null && String(minutes).trim() !== "") {
    const n = Number(minutes);
    return Number.isFinite(n) ? Math.round(n) : NaN;
  }
  const hours = raw[hoursKey];
  if (hours !== undefined && hours !== null && String(hours).trim() !== "") {
    const n = Number(hours);
    return Number.isFinite(n) ? Math.round(n * 60) : NaN;
  }
  return undefined;
}

/** Accepts 2026-12-15 and common spreadsheet date values. */
export function toISODate(value: unknown): string | null {
  if (value == null || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // XLSX gives a local Date for a date cell. Read it on the local clock, or
    // the hours get filed a day early everywhere east of Greenwich.
    return isoDate(value);
  }

  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return isoDate(parsed);
  return null;
}

/** Turns one raw spreadsheet row into an IngestRow, or explains why it cannot. */
export function toIngestRow(
  raw: Record<string, unknown>,
  line: number,
): { row: IngestRow } | { error: RowError } {
  const fail = (reason: string) => ({ error: { line, reason, payload: raw } });

  const employee = raw.employee == null ? "" : String(raw.employee).trim();
  if (!employee) return fail("employee is missing");

  const workDate = toISODate(raw.work_date);
  if (!workDate) return fail(`work_date is missing or not a date: ${String(raw.work_date ?? "")}`);

  const total = toMinutes(raw, "total_hours", "total_minutes");
  if (total === undefined) return fail("total_hours or total_minutes is missing");
  if (Number.isNaN(total)) return fail("total_hours or total_minutes is not a number");
  if (total === null || total <= 0) return fail("total time must be more than zero");
  if (total > 1440) return fail("total time cannot be more than 24 hours in one day");

  const approved = toMinutes(raw, "approved_hours", "approved_minutes");
  if (Number.isNaN(approved)) return fail("approved_hours or approved_minutes is not a number");
  if (approved != null && approved > total) {
    return fail("approved time cannot be more than total time");
  }
  if (approved != null && approved < 0) return fail("approved time cannot be negative");

  const deviceCode = raw.device_code == null ? "" : String(raw.device_code).trim();
  const recordingId = raw.recording_id == null ? "" : String(raw.recording_id).trim();

  return {
    row: {
      employee_code: employee,
      work_date: workDate,
      total_minutes: total,
      approved_minutes: approved === undefined ? null : approved,
      device_code: deviceCode || null,
      recording_id: recordingId || null,
    },
  };
}

function mapRows(records: Record<string, unknown>[]): { rows: ParsedRow[]; errors: RowError[] } {
  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];

  records.forEach((record, index) => {
    // Header is line 1, so the first data row is line 2.
    const line = index + 2;

    const mapped: Record<string, unknown> = {};
    let sawKnownColumn = false;
    for (const [key, value] of Object.entries(record)) {
      const target = normaliseKey(key);
      if (target) {
        mapped[target] = value;
        sawKnownColumn = true;
      }
    }

    if (!sawKnownColumn) return; // Blank or decorative line.
    if (Object.values(mapped).every((v) => v == null || String(v).trim() === "")) return;

    const result = toIngestRow(mapped, line);
    if ("row" in result) rows.push({ line, row: result.row });
    else errors.push(result.error);
  });

  return { rows, errors };
}

export async function parseDelimited(file: File): Promise<Record<string, unknown>[]> {
  const text = await file.text();
  const result = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });
  return result.data ?? [];
}

export async function parseSheet(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const book = XLSX.read(buffer, { cellDates: true });
  const first = book.SheetNames[0];
  if (!first) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[first], { defval: "" });
}

/** The rows of a CSV, TSV or Excel file, whichever it is. */
export async function readRecords(file: File): Promise<Record<string, unknown>[]> {
  const ext = extensionOf(file.name);
  return ext === ".csv" || ext === ".tsv" || ext === ".txt"
    ? parseDelimited(file)
    : parseSheet(file);
}

/** Reads one file. Unsupported types are skipped, not failed (rule 5.3). */
export async function parseFile(file: File, path?: string): Promise<ParsedFile> {
  const ext = extensionOf(file.name);
  const base: Omit<ParsedFile, "rows" | "errors" | "status"> = {
    file,
    path: path ?? file.name,
    checksum: await checksumOf(file),
  };

  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return {
      ...base,
      rows: [],
      errors: [],
      status: "skipped",
      skippedReason: `${ext || "This file type"} is not a CSV or Excel file. The upload is for hours, not videos.`,
    };
  }

  try {
    const records =
      ext === ".csv" || ext === ".tsv" || ext === ".txt"
        ? await parseDelimited(file)
        : await parseSheet(file);

    const { rows, errors } = mapRows(records);

    const status: ParsedFile["status"] =
      rows.length === 0 && errors.length > 0
        ? "failed"
        : errors.length > 0
          ? "partial"
          : "done";

    return { ...base, rows, errors, status };
  } catch (e) {
    return {
      ...base,
      rows: [],
      errors: [
        {
          line: 0,
          reason: e instanceof Error ? e.message : "The file could not be read",
          payload: {},
        },
      ],
      status: "failed",
    };
  }
}

export async function parseFiles(files: File[]): Promise<ParsedFile[]> {
  const out: ParsedFile[] = [];
  for (const file of files) {
    // webkitRelativePath is set when a whole folder is picked.
    const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    out.push(await parseFile(file, path));
  }
  return out;
}
