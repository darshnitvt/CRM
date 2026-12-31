/**
 * What Financial analysis can be tested without a database: the month labels,
 * the date range the money is read over, and the exported file.
 *
 * Run from web/:
 *   node --experimental-strip-types --loader ./scripts/resolve_ts.mjs scripts/test_finance.mts
 *
 * The split arithmetic itself lives in financial_analysis() and
 * financial_trend(), so it can only be tested against a real database.
 */
import { toCsv, type Column } from "@/lib/report-export";
import { monthLabel } from "@/lib/format";
import { resolveRange } from "@/lib/report-range";

let pass = 0, fail = 0;
function eq(label: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
}

// shortMonth, copied verbatim from finance-client.tsx (a .tsx cannot be imported here).
function shortMonth(iso: string): string {
  const full = monthLabel(iso);
  const [name, year] = full.split(" ");
  return name && year ? `${name.slice(0, 3)} ${year}` : full;
}

// --- month labels never slide a month, in any time zone -------------
eq("Dec", shortMonth("2026-12-01"), "Dec 2026");
eq("Jan", shortMonth("2026-01-01"), "Jan 2026");
eq("Jul", shortMonth("2026-07-01"), "Jul 2026");
// The one that broke before: a January 1st east of Greenwich used to read Dec.
eq("new year", shortMonth("2027-01-01"), "Jan 2027");
eq("leap Feb", shortMonth("2028-02-01"), "Feb 2028");

// --- the range the money is read over -------------------------------
eq("a month", resolveRange("month", "2026-12-30", "", ""), { from: "2026-12-01", to: "2026-12-31" });
eq("a year", resolveRange("year", "2026-12-30", "", ""), { from: "2026-01-01", to: "2026-12-31" });
eq("a day", resolveRange("day", "2026-12-30", "", ""), { from: "2026-12-30", to: "2026-12-30" });
eq("Feb in a leap year", resolveRange("month", "2028-02-15", "", ""), { from: "2028-02-01", to: "2028-02-29" });

// --- the split reconciles, and the CSV carries the cent it shows -----
type Row = { hotel_amount: number; tvt_fee: number; partner_commission: number; tvt_net: number };
const cols: Column<Row>[] = [
  { key: "hotel_amount", label: "Hotel earns", numeric: true },
  { key: "tvt_fee", label: "TVT fee", numeric: true },
  { key: "partner_commission", label: "Partner takes", numeric: true },
  { key: "tvt_net", label: "TVT keeps", numeric: true },
];
const row: Row = { hotel_amount: 9000, tvt_fee: 1800, partner_commission: 450, tvt_net: 1350 };
eq("fee = commission + net", row.partner_commission + row.tvt_net, row.tvt_fee);
eq(
  "csv",
  toCsv([row], cols),
  "\ufeffHotel earns,TVT fee,Partner takes,TVT keeps\r\n9000,1800,450,1350\r\n",
);

// A partner name with a comma must not split the CSV into an extra column.
type Named = { hotel_name: string; partner_name: string | null };
const named: Column<Named>[] = [
  { key: "hotel_name", label: "Hotel" },
  { key: "partner_name", label: "Referral partner" },
];
eq(
  "comma in a name",
  toCsv([{ hotel_name: 'The "Grand", Mumbai', partner_name: null }], named),
  '\ufeffHotel,Referral partner\r\n"The ""Grand"", Mumbai",\r\n',
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
