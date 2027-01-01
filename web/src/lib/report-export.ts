/**
 * Turning a report into a file the user can send on.
 *
 * Both formats are produced in the browser from rows already on screen, so what
 * is downloaded is exactly what was shown. Nothing is uploaded to make a file.
 *
 * The PDF is the design's A4 page (design/css/report.css and
 * design/html/report-hotel.html): a black band with the mark, a big title, a
 * grey sub-line, a table whose head sits on a red rule, a grey total row, and a
 * foot with a note on the left and the page number on the right. Only the
 * *look* lives here. Which columns go into a file is decided by the caller, and
 * the ID report's caller may never hand this writer a name, a contact detail or
 * an amount - no styling here could hide one if it did.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export type Column<T> = {
  key: keyof T & string;
  label: string;
  /** Right-aligned in the PDF and left bare in the CSV. */
  numeric?: boolean;
  /** Overrides the default alignment. report.css sets every column but the first to the right. */
  align?: "left" | "right";
  /**
   * How the value is printed in the PDF - a date as "01 Dec 2026", hours as
   * "25.0". The CSV never uses this: a spreadsheet wants the raw value.
   */
  format?: (row: T) => string;
};

/** RFC 4180: quote anything with a comma, a quote or a newline; double the quotes. */
/**
 * A spreadsheet treats a cell that opens with = + - @ (or a tab/return) as a
 * formula, so a name like `=HYPERLINK("http://evil","click")` would run when the
 * exported file is opened. Prefixing it with an apostrophe makes the spreadsheet
 * read it as text; the apostrophe is not displayed. A genuine negative number is
 * left alone, so numeric columns still import as numbers.
 */
function neutraliseFormula(s: string): string {
  if (!/^[=+\-@\t\r]/.test(s)) return s;
  if (/^-?\d+(\.\d+)?$/.test(s)) return s; // a plain number, not a formula
  return `'${s}`;
}

function csvCell(value: unknown): string {
  const s = neutraliseFormula(value == null ? "" : String(value));
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const head = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(","));
  // A leading BOM so Excel opens UTF-8 correctly instead of mangling it.
  return "\ufeff" + [head, ...body].join("\r\n") + "\r\n";
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv<T>(rows: T[], columns: Column<T>[], filename: string) {
  download(new Blob([toCsv(rows, columns)], { type: "text/csv;charset=utf-8" }), filename);
}

// ---------------------------------------------------------------------------
// The A4 page
// ---------------------------------------------------------------------------

/**
 * design pixels -> PDF points. report.css draws the page as 794 x 1123 CSS
 * pixels, so every measurement below is the design's own number put through
 * this one conversion rather than a value picked by eye.
 */
const PT = 595.28 / 794;
const px = (n: number) => n * PT;

type Ink = readonly [number, number, number];

/**
 * design/css/tokens.css as numbers. A PDF has no CSS variables, so this is the
 * one place in the app where the palette is written out; every value here is a
 * token copied from that file and none of them is invented.
 */
const INK = {
  black: [0x14, 0x12, 0x12], // --black
  surface: [0xff, 0xff, 0xff], // --surface
  red: [0xdf, 0x31, 0x39], // --red
  pink: [0xf2, 0xa3, 0xa4], // --pink
  petal: [0xf2, 0x79, 0x7c], // --line-4
  blush: [0xf6, 0xa9, 0xa9], // --estimate
  muted: [0x62, 0x5c, 0x5a], // --text-muted
  line: [0xde, 0xda, 0xd8], // --line
  lineTable: [0xe8, 0xe5, 0xe4], // --line-table
  surfaceTotal: [0xf5, 0xf4, 0xf3], // --surface-total
} as const satisfies Record<string, Ink>;

/** autotable and jsPDF both want a mutable triple. */
const rgb = (c: Ink): [number, number, number] => [c[0], c[1], c[2]];

const SIDE = px(48); // .a4 .paper-head / .paper-body side padding
const BAND_H = px(84); // 24 padding + 36 mark + 24 padding
const FOOT_H = px(63.5); // .paper-note: 16 top + 19.5 line + 28 bottom

/**
 * The mark, as the four curves of the logo. Each entry is the start point and
 * one cubic bezier written relative to it, in the SVG's own 38x38 box.
 */
const MARK: ReadonlyArray<{
  ink: Ink;
  from: readonly [number, number];
  curve: readonly number[];
}> = [
  { ink: INK.red, from: [6.5, 8.5], curve: [10.5, 0, 10.5, 6.1, 25, 6.1] },
  { ink: INK.pink, from: [6.5, 15.5], curve: [10.5, 0, 10.5, 2.1, 25, 2.1] },
  { ink: INK.petal, from: [6.5, 22.5], curve: [10.5, 0, 10.5, -1.9, 25, -1.9] },
  { ink: INK.blush, from: [6.5, 29.5], curve: [10.5, 0, 10.5, -5.9, 25, -5.9] },
];

function drawMark(doc: jsPDF, x: number, y: number, size: number) {
  const k = size / 38;
  doc.setFillColor(...rgb(INK.black));
  doc.roundedRect(x, y, size, size, 11 * k, 11 * k, "F");
  doc.setLineWidth(3.2 * k);
  doc.setLineCap("round");
  for (const stroke of MARK) {
    doc.setDrawColor(...rgb(stroke.ink));
    doc.lines([[...stroke.curve]], x + stroke.from[0] * k, y + stroke.from[1] * k, [k, k], "S");
  }
  doc.setLineCap("butt");
}

/** The black band at the top of every page. */
function drawBand(doc: jsPDF, kind: string) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...rgb(INK.black));
  doc.rect(0, 0, w, BAND_H, "F");
  drawMark(doc, SIDE, (BAND_H - px(36)) / 2, px(36));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(px(19));
  doc.setTextColor(...rgb(INK.surface));
  doc.text("TVT-CRM", SIDE + px(36) + px(10), BAND_H / 2, { baseline: "middle" });
  doc.text(kind, w - SIDE, BAND_H / 2, { align: "right", baseline: "middle" });
}

/** Title and grey sub-line, on the first page only. Returns where the table starts. */
function drawHeading(doc: jsPDF, title: string, subtitle: string): number {
  let y = BAND_H + px(36); // .a4 .paper-body padding-top
  doc.setFont("helvetica", "bold");
  doc.setFontSize(px(34));
  doc.setTextColor(...rgb(INK.black));
  doc.text(title, SIDE, y + px(34) * 0.78);
  y += px(34 * 1.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(px(13));
  doc.setTextColor(...rgb(INK.muted));
  doc.text(subtitle, SIDE, y + px(13) * 1.1);
  y += px(13 * 1.5);

  return y + px(24); // .paper table { margin-top: 24px }
}

/** The rule, the note and "Page n of m". Drawn last, once the count is known. */
function drawFoot(doc: jsPDF, note: string, page: number, pages: number) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const top = h - FOOT_H;

  doc.setDrawColor(...rgb(INK.line));
  doc.setLineWidth(px(1));
  doc.line(SIDE, top, w - SIDE, top);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(px(13));
  doc.setTextColor(...rgb(INK.muted));
  const baseline = top + px(16) + px(13) * 1.1;
  if (note) doc.text(note, SIDE, baseline);
  doc.text(`Page ${page} of ${pages}`, w - SIDE, baseline, { align: "right" });
}

export type PdfMeta = {
  /** Big title in the body of the page. */
  title: string;
  /** The grey line under it. */
  subtitle: string;
  /** Printed at the right of the black band. Defaults to the title. */
  kind?: string;
  /** The left half of the page foot. */
  note?: string;
  /** A ready-made total row, as many cells as there are columns. */
  total?: string[];
  /** The design's report pages are portrait; a table with many columns needs landscape. */
  orientation?: "portrait" | "landscape";
  /**
   * What goes into the PDF's own properties, which are part of the file's
   * bytes. Stated by the caller rather than built from the data, so a report
   * that may not name anybody cannot name somebody here by accident.
   */
  properties?: { title: string; subject: string };
};

/**
 * The finished document, before it is saved. Split out from downloadPdf so the
 * exact bytes a user would receive can be built and read back in a test - the
 * ID report's privacy boundary is only worth as much as it can be checked.
 */
export function buildPdf<T>(rows: T[], columns: Column<T>[], meta: PdfMeta): jsPDF {
  const doc = new jsPDF({
    orientation: meta.orientation ?? "landscape",
    unit: "pt",
    format: "a4",
  });
  const kind = meta.kind ?? meta.title;

  // Every one of these ends up in the file. No author name, no data-derived
  // keywords: only what the caller chose to put on the page already.
  doc.setProperties({
    title: meta.properties?.title ?? kind,
    subject: meta.properties?.subject ?? meta.subtitle,
    author: "TVT-CRM",
    keywords: "",
    creator: "TVT-CRM",
  });

  drawBand(doc, kind);
  const startY = drawHeading(doc, meta.title, meta.subtitle);

  const cell = (row: T, column: Column<T>) => {
    if (column.format) return column.format(row);
    const value = row[column.key];
    return value == null ? "—" : String(value);
  };

  const halign = (column: Column<T>): "left" | "right" =>
    column.align ?? (column.numeric ? "right" : "left");

  autoTable(doc, {
    startY,
    // Continuation pages have the band but no title, so they start higher.
    margin: { top: BAND_H + px(28), bottom: FOOT_H, left: SIDE, right: SIDE },
    theme: "plain",
    showHead: "everyPage",
    showFoot: meta.total ? "lastPage" : "never",
    // columnStyles reaches the body only, so the head and the total row carry
    // their alignment themselves - otherwise a right-aligned column would have
    // a left-aligned label sitting over it.
    head: [columns.map((c) => ({ content: c.label, styles: { halign: halign(c) } }))],
    body: rows.map((r) => columns.map((c) => cell(r, c))),
    foot: meta.total
      ? [
          meta.total.map((text, i) => {
            const column = columns[i];
            return {
              content: text,
              styles: { halign: column ? halign(column) : ("left" as const) },
            };
          }),
        ]
      : undefined,
    styles: {
      font: "helvetica",
      fontSize: px(14),
      // .a4 .paper td - the row height that lets 31 days and the total share a page.
      cellPadding: { top: px(2.5), bottom: px(2.5), left: px(8), right: px(8) },
      textColor: rgb(INK.black),
      lineColor: rgb(INK.lineTable),
      lineWidth: { bottom: px(1) },
      valign: "middle",
      overflow: "linebreak",
    },
    headStyles: {
      fontSize: px(13),
      fontStyle: "bold",
      textColor: rgb(INK.muted),
      fillColor: false,
      lineColor: rgb(INK.red),
      lineWidth: { bottom: px(2) },
      cellPadding: { top: px(8), bottom: px(8), left: px(8), right: px(8) },
    },
    footStyles: {
      fontStyle: "bold",
      textColor: rgb(INK.black),
      fillColor: rgb(INK.surfaceTotal),
      lineWidth: 0,
      cellPadding: { top: px(5), bottom: px(5), left: px(8), right: px(8) },
    },
    columnStyles: Object.fromEntries(
      columns.map((c, i) => [i, { halign: halign(c) }]),
    ),
    willDrawPage: (data) => {
      if (data.pageNumber > 1) drawBand(doc, kind);
    },
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    drawFoot(doc, meta.note ?? "", page, pages);
  }

  return doc;
}

export function downloadPdf<T>(rows: T[], columns: Column<T>[], filename: string, meta: PdfMeta) {
  buildPdf(rows, columns, meta).save(filename);
}
