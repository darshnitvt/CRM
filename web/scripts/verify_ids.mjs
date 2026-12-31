/**
 * Checks the live IDs against the scheme migration 006 is supposed to produce.
 *
 * Run it twice: BEFORE the migration it prints what the codes will become, so
 * you can see the change before committing to it; AFTER, it reports PASS/FAIL
 * per row. The rules here are a deliberate second implementation of the SQL in
 * migrations/006_tvt_id_scheme.sql - if the two ever disagree, one of them is
 * wrong, and that is the point of checking.
 *
 *   npm run verify-ids
 */

const URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;

if (!URL || !KEY) {
  console.error(
    "SUPABASE_URL and SUPABASE_SECRET_KEY are needed.\n" +
      "Run it as: npm run verify-ids",
  );
  process.exit(1);
}

async function get(path) {
  const res = await fetch(`${URL}/rest/v1/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/** private.hotel_slug_from_name() */
function slugFromName(name) {
  let words = (name ?? "").toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  if (words.length > 1 && words[0] === "THE") words = words.slice(1);
  let s;
  if (words.length === 0) s = "XXXX";
  else if (words.length === 1) s = words[0].slice(0, 3) + words[0].slice(-1);
  else s = words[0][0] + words[0].slice(-1) + words[1][0] + words[1].slice(-1);
  return (s + "XXXX").slice(0, 4);
}

/** private.unique_hotel_slug(), against the slugs already handed out. */
function uniqueSlug(name, taken) {
  const base = slugFromName(name);
  let test = base;
  let n = 1;
  while (taken.has(test)) {
    n += 1;
    if (n > 99) throw new Error(`No free ID letters for "${name}"`);
    test = n <= 9 ? base.slice(0, 3) + n : base.slice(0, 2) + String(n).padStart(2, "0");
  }
  return test;
}

const pad = (n, min) => String(n).padStart(Math.max(min, String(n).length), "0");

// hotel_slug only exists once 006 has run, and this script has to work before
// that too - asking for a column that is not there is a 400, not an empty one.
const FIELDS = "id,hotel_no,hotel_code,name,onboarded_on,created_at";
let hotels;
try {
  hotels = await get(`hotels?select=${FIELDS},hotel_slug&order=hotel_no`);
} catch (e) {
  if (!String(e.message).includes("hotel_slug")) throw e;
  hotels = await get(`hotels?select=${FIELDS}&order=hotel_no`);
}
const employees = await get("employees?select=id,hotel_id,employee_no,employee_code,login_email");
const devices = await get("devices?select=id,hotel_id,device_no,device_code");

// Same order the migration walks them in: oldest registration first.
const ordered = [...hotels].sort((a, b) => {
  const da = a.onboarded_on ?? a.created_at.slice(0, 10);
  const db = b.onboarded_on ?? b.created_at.slice(0, 10);
  return da === db ? a.hotel_no - b.hotel_no : da < db ? -1 : 1;
});

const taken = new Set();
const yearSeq = new Map();
const expected = new Map();

for (const h of ordered) {
  const slug = uniqueSlug(h.name, taken);
  taken.add(slug);
  const yy = Number((h.onboarded_on ?? h.created_at.slice(0, 10)).slice(0, 4)) % 100;
  const no = (yearSeq.get(yy) ?? 0) + 1;
  yearSeq.set(yy, no);
  expected.set(h.id, { slug, code: `TVT-${slug}-${pad(yy, 2)}${pad(no, 2)}`, name: h.name });
}

let checked = 0;
let wrong = 0;
const applied = hotels.every((h) => h.hotel_slug);

console.log(applied
  ? "Migration 006 looks applied (every hotel has its four letters). Checking.\n"
  : "Migration 006 is NOT applied yet. Showing what the codes will become.\n");

console.log("HOTELS");
for (const h of ordered) {
  const e = expected.get(h.id);
  const ok = h.hotel_code === e.code;
  checked += 1;
  if (applied && !ok) wrong += 1;
  console.log(
    `  ${h.name.padEnd(20)} ${String(h.hotel_code).padEnd(16)} ${applied ? (ok ? "OK" : "-> " + e.code + "  MISMATCH") : "-> " + e.code}`,
  );
}

const byHotel = (rows) => {
  const m = new Map();
  for (const r of rows) (m.get(r.hotel_id) ?? m.set(r.hotel_id, []).get(r.hotel_id)).push(r);
  return m;
};

for (const [label, rows, noField, codeField, tag] of [
  ["EMPLOYEES", employees, "employee_no", "employee_code", "EMP"],
  ["DEVICES", devices, "device_no", "device_code", "DEV"],
]) {
  console.log(`\n${label}`);
  const grouped = byHotel(rows);
  for (const h of ordered) {
    const mine = (grouped.get(h.id) ?? []).sort((a, b) => a[noField] - b[noField]);
    if (!mine.length) continue;
    for (const r of mine) {
      const want = `TVT-${expected.get(h.id).slug}-${tag}${pad(r[noField], 2)}`;
      const ok = r[codeField] === want;
      checked += 1;
      if (applied && !ok) wrong += 1;
      console.log(
        `  ${String(r[codeField]).padEnd(18)} ${applied ? (ok ? "OK" : "-> " + want + "  MISMATCH") : "-> " + want}`,
      );
    }
  }
}

// The one thing Niyojan must never receive is a name. The hotel's four letters
// are in the ID by design and by the owner's decision; an EMPLOYEE's name is
// not, and this is what proves it.
console.log("\nNAME LEAK CHECK (employee names must not appear in employee IDs)");
let leaks = 0;
const named = await get("employees?select=employee_code,full_name");
for (const e of named) {
  for (const w of String(e.full_name).toUpperCase().split(/[^A-Z]+/)) {
    if (w.length >= 4 && String(e.employee_code).toUpperCase().includes(w)) {
      console.log(`  LEAK: ${e.employee_code} contains "${w}" from "${e.full_name}"`);
      leaks += 1;
    }
  }
}
console.log(leaks === 0 ? "  PASS - no employee name appears in any employee ID" : `  FAIL - ${leaks}`);

console.log(
  `\n${checked} IDs checked.` +
    (applied ? ` ${wrong} wrong, ${leaks} name leaks.` : " Nothing changed; the migration has not run."),
);
process.exit(applied && (wrong > 0 || leaks > 0) ? 1 : 0);
