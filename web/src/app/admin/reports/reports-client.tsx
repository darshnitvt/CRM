"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import { Check, Download, Eye, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type ReportHoursRow, type ReportIdRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Dialog } from "@/components/ui/dialog";
import { PeriodPicker } from "@/components/period-picker";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { cn } from "@/lib/utils";
import { downloadCsv, downloadPdf, type Column } from "@/lib/report-export";
import { describeRange, isoDate, resolveRange, type RangeKind } from "@/lib/report-range";

/*
  Reports: the two files that leave the system.

  The hotel report goes to a hotel and carries that hotel's own hours. The ID
  report goes to Niyojan, who must never learn who or where anyone is, so it
  carries nothing but what report_ids() returns - a work date, three codes and
  the hours. Both column lists are written out once, below, and nothing on this
  screen builds a column list from anything else. Nothing is hidden with CSS
  either: what is not in the list never reaches the file in the first place.
*/

type Which = "hotel" | "ids";
type Hotel = { id: string; hotel_code: string; name: string };

/** "01 Dec 2026", as the design prints a date on a report page. */
function day(value: string): string {
  try {
    return format(parseISO(value), "dd MMM yyyy");
  } catch {
    return value;
  }
}

/** "25.0" - the design shows hours to one decimal. The CSV keeps the raw value. */
function hoursText(value: number | null): string {
  return value == null ? "—" : Number(value).toFixed(1);
}

function sumHours(rows: { total_hours: number; approved_hours: number }[]) {
  return rows.reduce(
    (acc, r) => ({
      total: acc.total + Number(r.total_hours),
      approved: acc.approved + Number(r.approved_hours),
    }),
    { total: 0, approved: 0 },
  );
}

// One hotel per file: the date and that hotel's hours, exactly as the design
// lists them under "In the file".
const HOTEL_COLUMNS: Column<ReportHoursRow>[] = [
  { key: "work_date", label: "Date", format: (r) => day(r.work_date) },
  {
    key: "total_hours",
    label: "Recorded hours",
    align: "right",
    format: (r) => hoursText(r.total_hours),
  },
  {
    key: "approved_hours",
    label: "Approved hours",
    align: "right",
    format: (r) => hoursText(r.approved_hours),
  },
];

// "All hotels" is not the design's case, but report_hours still answers it, and
// rows from several hotels have to say which hotel each one belongs to.
const HOTEL_COLUMNS_ALL: Column<ReportHoursRow>[] = [
  { key: "work_date", label: "Date", format: (r) => day(r.work_date) },
  { key: "hotel_code", label: "Hotel ID", align: "right" },
  { key: "hotel_name", label: "Hotel", align: "right" },
  {
    key: "total_hours",
    label: "Recorded hours",
    align: "right",
    format: (r) => hoursText(r.total_hours),
  },
  {
    key: "approved_hours",
    label: "Approved hours",
    align: "right",
    format: (r) => hoursText(r.approved_hours),
  },
];

/**
 * The Niyojan report, in full: a date and the approved hours for it.
 *
 * Two columns, and no third one may ever be added. Anything that identifies a
 * hotel, a person or a device - including the TVT- codes, whose letters come
 * from the hotel's name - undoes the privacy boundary report_ids() exists to
 * keep. This is the one change this file must never take.
 */
const ID_COLUMNS: Column<ReportIdRow>[] = [
  { key: "work_date", label: "Date", format: (r) => day(r.work_date) },
  {
    key: "approved_hours",
    label: "Hours",
    align: "right",
    format: (r) => hoursText(r.approved_hours),
  },
];

const today = () => isoDate();

// ---------------------------------------------------------------------------
// One A4 report page, used both for the preview and for the full page
// ---------------------------------------------------------------------------

type PaperCell = { text: string; align: "left" | "right" };

function headCells<T>(columns: Column<T>[]): PaperCell[] {
  return columns.map((c, i) => ({ text: c.label, align: i === 0 ? "left" : "right" }));
}

function bodyCells<T>(row: T, columns: Column<T>[]): PaperCell[] {
  return columns.map((c, i) => ({
    text: c.format ? c.format(row) : row[c.key] == null ? "—" : String(row[c.key]),
    align: c.align ?? (c.numeric ? "right" : i === 0 ? "left" : "right"),
  }));
}

function totalCells(values: string[]): PaperCell[] {
  return values.map((text, i) => ({ text, align: i === 0 ? "left" : "right" }));
}

/**
 * The TVT-CRM mark. Each stroke takes its colour from a token, so the mark
 * follows the palette like everything else on the screen.
 */
function BrandMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 38 38" fill="none" className={cn("shrink-0", className)}>
      <rect width="38" height="38" rx="11" className="fill-[var(--black)]" />
      <path
        d="M6.5 8.5C17 8.5 17 14.6 31.5 14.6"
        className="stroke-[var(--red)]"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M6.5 15.5C17 15.5 17 17.6 31.5 17.6"
        className="stroke-[var(--pink)]"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M6.5 22.5C17 22.5 17 20.6 31.5 20.6"
        className="stroke-[var(--line-4)]"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M6.5 29.5C17 29.5 17 23.6 31.5 23.6"
        className="stroke-[var(--estimate)]"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Paper({
  kind,
  title,
  subtitle,
  note,
  head,
  body,
  total,
  a4 = false,
}: {
  kind: string;
  title: string;
  subtitle: string;
  note?: string;
  head: PaperCell[];
  body: PaperCell[][];
  total?: PaperCell[];
  /** The full page: bigger title, the design's wider margins, and the foot note. */
  a4?: boolean;
}) {
  const pad = a4 ? "px-2 py-[3px]" : "px-[3px] py-2 sm:px-1.5";
  const align = (cell: PaperCell, i: number) =>
    i === 0 || cell.align === "left" ? "text-left" : "text-right";

  return (
    <div className="overflow-hidden rounded-md border border-[var(--on-black-muted)] bg-[var(--surface)] shadow-[0_18px_40px_-28px_var(--black)]">
      <div
        className={cn(
          "flex items-center gap-2.5 bg-[var(--black)] text-[var(--surface)]",
          a4 ? "px-6 py-5 text-[19px] sm:px-12" : "px-5 py-3 text-[15px]",
        )}
      >
        <BrandMark className={a4 ? "size-9" : "size-[26px]"} />
        <span className="font-display font-semibold tracking-[-0.02em]">TVT-CRM</span>
        <span className="ml-auto font-display font-semibold tracking-[-0.02em]">{kind}</span>
      </div>

      <div className={a4 ? "px-6 pt-9 sm:px-12" : "px-3.5 py-4 sm:p-5"}>
        <div
          className={cn(
            "font-display font-semibold leading-tight tracking-[-0.02em]",
            a4 ? "text-[28px] sm:text-[34px]" : "text-[22px]",
          )}
        >
          {title}
        </div>
        <span className="text-[13px] text-[var(--text-muted)]">{subtitle}</span>

        <div className="-mx-1 overflow-x-auto px-1">
          <table
            className={cn(
              "w-full border-collapse tabular-nums",
              a4 ? "mt-6 text-[14px]" : "mt-3.5 text-[12.5px] sm:text-[14px]",
            )}
          >
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th
                    key={cell.text}
                    scope="col"
                    className={cn(
                      "whitespace-nowrap border-b-2 border-[var(--red)] font-semibold text-[var(--text-muted)]",
                      a4 ? "px-2 py-2 text-[13px]" : "px-[3px] py-2 text-[12px] sm:px-1.5 sm:text-[13px]",
                      align(cell, i),
                    )}
                  >
                    {cell.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td
                      key={i}
                      className={cn(
                        "whitespace-nowrap border-b border-[var(--line-table)]",
                        pad,
                        align(cell, i),
                      )}
                    >
                      {cell.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {total ? (
              <tfoot>
                <tr>
                  {total.map((cell, i) => (
                    <td
                      key={i}
                      className={cn(
                        "whitespace-nowrap bg-[var(--surface-total)] font-semibold",
                        pad,
                        align(cell, i),
                      )}
                    >
                      {cell.text}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>

      {a4 ? (
        <div className="mx-6 border-t border-[var(--line)] pt-4 pb-7 text-[13px] text-[var(--text-muted)] sm:mx-12">
          {note}
        </div>
      ) : null}
    </div>
  );
}

/** What is in the file, and what is never in it. */
function FileLists({ inFile, never }: { inFile: string[]; never: string[] }) {
  return (
    <div className="mt-auto grid grid-cols-2 gap-2.5 text-sm sm:gap-4 sm:text-[15px]">
      <div>
        <b className="mb-1 block font-semibold">In the file</b>
        {inFile.map((item) => (
          <span key={item} className="flex items-start gap-2 py-1">
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            {item}
          </span>
        ))}
      </div>
      <div>
        <b className="mb-1 block font-semibold">Never in the file</b>
        {never.map((item) => (
          <span key={item} className="flex items-start gap-2 py-1">
            <X className="mt-0.5 size-4 shrink-0" aria-hidden />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One of the two cards: the heading, the preview, the two lists and the buttons. */
// The card only lays out whatever columns it is handed, so it does not care
// which fields a row has. The hotel report still carries both hour columns; the
// Niyojan report now carries one.
function ReportCard<T>({
  heading,
  blurb,
  paper,
  columns,
  rows,
  total,
  state,
  inFile,
  never,
  onFullPage,
  onSave,
}: {
  heading: string;
  blurb: string;
  paper: { kind: string; title: string; subtitle: string; note: string };
  columns: Column<T>[];
  rows: T[];
  total: string[];
  state: { loading: boolean; error: unknown };
  inFile: string[];
  never: string[];
  onFullPage: () => void;
  onSave: (format: "pdf" | "csv") => void;
}) {
  const empty = rows.length === 0;

  return (
    <Card className="flex flex-col gap-4 p-[22px]">
      <div>
        <h2 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em]">
          {heading}
        </h2>
        <p className="mt-1 text-[15px] text-[var(--text-soft)]">{blurb}</p>
      </div>

      {state.loading ? <LoadingState label="Building the report" /> : null}
      {!state.loading && state.error ? <ErrorState error={state.error} /> : null}
      {!state.loading && !state.error && empty ? (
        <EmptyState title="Nothing to report" detail="No hours were recorded in this period." />
      ) : null}

      {!state.loading && !state.error && !empty ? (
        <>
          <Paper
            kind={paper.kind}
            title={paper.title}
            subtitle={paper.subtitle}
            head={headCells(columns)}
            body={rows.slice(0, 5).map((r) => bodyCells(r, columns))}
            total={rows.length <= 5 ? totalCells(total) : undefined}
          />
          <p className="text-[13px] text-[var(--text-muted)]">
            {rows.length} row{rows.length === 1 ? "" : "s"} in the file
            {rows.length > 5 ? "; the first five are shown" : ""}.
          </p>
        </>
      ) : null}

      <FileLists inFile={inFile} never={never} />

      <div className="flex flex-wrap gap-2.5">
        <Button onClick={() => onSave("pdf")} disabled={empty} className="max-[621px]:flex-1">
          <Download aria-hidden /> PDF
        </Button>
        <Button
          variant="outline"
          onClick={() => onSave("csv")}
          disabled={empty}
          className="max-[621px]:flex-1"
        >
          <Download aria-hidden /> CSV
        </Button>
        <Button
          variant="outline"
          onClick={onFullPage}
          disabled={empty}
          className="max-[621px]:flex-1"
        >
          <Eye aria-hidden /> See full page
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------

export function ReportsClient() {
  const [kind, setKind] = React.useState<RangeKind>("month");
  const [anchor, setAnchor] = React.useState(today);
  const [customFrom, setCustomFrom] = React.useState(today);
  const [customTo, setCustomTo] = React.useState(today);
  const [hotelId, setHotelId] = React.useState("");
  const [fullPage, setFullPage] = React.useState<Which | null>(null);

  const { from, to } = resolveRange(kind, anchor, customFrom, customTo);

  const hotels = useAsync<Hotel[]>(async () => {
    const { data, error } = await createClient()
      .from("hotels")
      .select("id, hotel_code, name")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Hotel[];
  }, []);

  const hoursState = useAsync<ReportHoursRow[]>(
    () => rpc.reportHours(createClient(), { from, to, hotelId: hotelId || null }),
    [from, to, hotelId],
  );

  const idsState = useAsync<ReportIdRow[]>(
    () => rpc.reportIds(createClient(), { from, to, hotelId: hotelId || null }),
    [from, to, hotelId],
  );

  const hotel = (hotels.data ?? []).find((h) => h.id === hotelId);
  const period = describeRange(from, to);
  const hotelRows = hoursState.data ?? [];
  const idRows = idsState.data ?? [];
  const hotelColumns = hotel ? HOTEL_COLUMNS : HOTEL_COLUMNS_ALL;
  const stem = `${from}_${to}`;

  // A period that has not ended can still gain hours, and the hotel reading the
  // file should be told so rather than find out later.
  const stillOpen = to >= isoDate();
  const hotelPaper = {
    kind: "Hotel report",
    title: hotel ? hotel.name : "All hotels",
    subtitle: hotel ? `${hotel.hotel_code}, ${period}` : period,
    note: stillOpen
      ? "This period is still open. These hours can change."
      : "Recorded and approved hours for this period.",
  };
  const idPaper = {
    kind: "Hours report",
    title: "Hours by date",
    subtitle: period,
    note: "Dates and approved hours only.",
  };

  const hotelTotals = sumHours(hotelRows);
  // Only one hours figure now, so this is summed here rather than by sumHours(),
  // which expects a recorded column as well.
  const idApprovedTotal = idRows.reduce((sum, r) => sum + Number(r.approved_hours ?? 0), 0);
  const hotelTotalRow = [
    "Total",
    ...(hotel ? [] : ["", ""]),
    hotelTotals.total.toFixed(1),
    hotelTotals.approved.toFixed(1),
  ];
  const idTotalRow = ["Total", idApprovedTotal.toFixed(1)];

  function saveHotel(fileFormat: "pdf" | "csv") {
    const scope = hotel ? hotel.hotel_code : "all-hotels";
    const name = `tvt-crm-hotel-report-${scope}-${stem}`;
    if (fileFormat === "csv") {
      downloadCsv(hotelRows, hotelColumns, `${name}.csv`);
      return;
    }
    downloadPdf(hotelRows, hotelColumns, `${name}.pdf`, {
      kind: hotelPaper.kind,
      title: hotelPaper.title,
      subtitle: hotelPaper.subtitle,
      note: hotelPaper.note,
      total: hotelTotalRow,
      orientation: "portrait",
      properties: { title: "Hotel report", subject: `${scope}, ${period}` },
    });
  }

  function saveIds(fileFormat: "pdf" | "csv") {
    // The name carries dates and nothing else: a file name travels further than
    // the file does, through inboxes, chat windows and shared folders.
    const name = `tvt-crm-hours-report-${stem}`;
    if (fileFormat === "csv") {
      downloadCsv(idRows, ID_COLUMNS, `${name}.csv`);
      return;
    }
    downloadPdf(idRows, ID_COLUMNS, `${name}.pdf`, {
      kind: idPaper.kind,
      title: idPaper.title,
      subtitle: idPaper.subtitle,
      note: idPaper.note,
      total: idTotalRow,
      orientation: "portrait",
      // Written out here, so nothing drawn from the rows can reach the
      // document properties by accident.
      properties: { title: "Hours report", subject: `Dates and approved hours, ${period}` },
    });
  }

  const shown = fullPage === "ids" ? idPaper : hotelPaper;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodPicker
          kind={kind}
          anchor={anchor}
          customFrom={customFrom}
          customTo={customTo}
          onKind={setKind}
          onAnchor={setAnchor}
          onCustomFrom={setCustomFrom}
          onCustomTo={setCustomTo}
          idPrefix="report"
        />
        <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
          <Label htmlFor="report-hotel">Hotel</Label>
          <Select id="report-hotel" value={hotelId} onChange={(e) => setHotelId(e.target.value)}>
            <option value="">All hotels</option>
            {(hotels.data ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.hotel_code} — {h.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid gap-5 min-[900px]:grid-cols-2">
        <ReportCard
          heading="Hotel report"
          blurb="For the hotel. One hotel in each file."
          paper={hotelPaper}
          columns={hotelColumns}
          rows={hotelRows}
          total={hotelTotalRow}
          state={hoursState}
          inFile={
            hotel
              ? ["Date", "Recorded hours", "Approved hours"]
              : ["Date", "Hotel ID and name", "Recorded hours", "Approved hours"]
          }
          never={["Other hotels", "TVT fee", "Commission"]}
          onFullPage={() => setFullPage("hotel")}
          onSave={saveHotel}
        />

        <ReportCard
          heading="Hours report"
          blurb="For Niyojan. The date and the approved hours, nothing else."
          paper={idPaper}
          columns={ID_COLUMNS}
          rows={idRows}
          total={idTotalRow}
          state={idsState}
          inFile={["Date", "Approved hours"]}
          never={["Hotel IDs", "Employee IDs", "Device IDs", "Names", "Contact details", "Rates", "Amounts"]}
          onFullPage={() => setFullPage("ids")}
          onSave={saveIds}
        />
      </div>

      <Dialog
        open={fullPage !== null}
        onClose={() => setFullPage(null)}
        title={shown.kind}
        description="Every row, laid out as the file prints it."
        className="max-h-[90vh] w-[min(60rem,calc(100vw-2rem))] overflow-y-auto"
      >
        {fullPage ? (
          <Paper
            a4
            kind={shown.kind}
            title={shown.title}
            subtitle={shown.subtitle}
            note={shown.note}
            head={fullPage === "ids" ? headCells(ID_COLUMNS) : headCells(hotelColumns)}
            body={
              fullPage === "ids"
                ? idRows.map((r) => bodyCells(r, ID_COLUMNS))
                : hotelRows.map((r) => bodyCells(r, hotelColumns))
            }
            total={totalCells(fullPage === "ids" ? idTotalRow : hotelTotalRow)}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
