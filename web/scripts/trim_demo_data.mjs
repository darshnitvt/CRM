/**
 * Trim the demo data down to a testing-sized set.
 *
 * Keeps every hotel, employee, device and rate, so every screen still has
 * something to show and the import and forms stay testable. Removes the
 * recordings outside the most recent month, which is where the bulk sits
 * (1,028 rows at the time of writing).
 *
 * DRY RUN BY DEFAULT. Nothing is deleted until you pass --apply.
 *
 *   npm run trim-demo              # show what would go, change nothing
 *   npm run trim-demo -- --apply   # actually delete
 *
 * Options
 *   --keep-months=N   keep the last N months of recordings (default 1)
 *   --trim-audit      also delete the audit rows for the recordings removed,
 *                     so the history screen is not full of demo noise
 *   --apply           perform the deletion
 *
 * Why it is safe
 *   * Nothing in the schema references recordings by foreign key, so no row
 *     elsewhere is orphaned.
 *   * recordings carries a BEFORE DELETE trigger (recording_locked) that
 *     refuses any change inside a locked month. The script checks for locked
 *     months first and stops rather than letting the trigger fail halfway.
 *   * It never touches hotels, employees, devices or hourly_rates.
 */

const URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

if (!URL || !SECRET) {
  console.error(
    "Missing SUPABASE_URL or SUPABASE_SECRET_KEY.\n" +
      "Run it through the npm script, which loads both env files:\n" +
      "  npm run trim-demo",
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const TRIM_AUDIT = args.includes("--trim-audit");
const keepArg = args.find((a) => a.startsWith("--keep-months="));
const KEEP_MONTHS = Math.max(1, Number(keepArg?.split("=")[1] ?? 1) || 1);

const H = {
  apikey: SECRET,
  Authorization: `Bearer ${SECRET}`,
  "Content-Type": "application/json",
};

/** Row count for a filter, without pulling the rows down. */
async function count(path) {
  const r = await fetch(`${URL}/rest/v1/${path}`, {
    headers: { ...H, Prefer: "count=exact", Range: "0-0" },
  });
  if (!r.ok) throw new Error(`count ${path}: ${r.status} ${await r.text()}`);
  return Number(r.headers.get("content-range")?.split("/")[1] ?? 0);
}

async function one(path) {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers: H });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

function monthStart(iso, backMonths) {
  const d = new Date(iso + "T00:00:00Z");
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (backMonths - 1), 1))
    .toISOString()
    .slice(0, 10);
}

const n = (x) => String(x).padStart(6);

async function main() {
  console.log("TVT-CRM demo data trim");
  console.log(APPLY ? "MODE: APPLY - rows will be deleted\n" : "MODE: DRY RUN - nothing will change\n");

  // ---- What is there now -------------------------------------------------
  const before = {};
  for (const t of ["hotels", "employees", "devices", "hourly_rates", "recordings", "audit_logs"]) {
    before[t] = await count(`${t}?select=id&limit=1`);
  }
  console.log("Current contents");
  for (const [t, c] of Object.entries(before)) console.log(`  ${t.padEnd(14)} ${n(c)}`);

  if (before.recordings === 0) {
    console.log("\nNo recordings to trim. Nothing to do.");
    return;
  }

  // ---- Work out the cut-off ---------------------------------------------
  const latest = await one("recordings?select=work_date&order=work_date.desc&limit=1");
  const earliest = await one("recordings?select=work_date&order=work_date.asc&limit=1");
  const cutoff = monthStart(latest[0].work_date, KEEP_MONTHS);

  console.log(
    `\nRecordings span ${earliest[0].work_date} to ${latest[0].work_date}` +
      `\nKeeping the last ${KEEP_MONTHS} month(s): everything from ${cutoff} onward.`,
  );

  const toDelete = await count(`recordings?select=id&work_date=lt.${cutoff}`);
  const toKeep = before.recordings - toDelete;
  console.log(`\n  recordings to delete  ${n(toDelete)}`);
  console.log(`  recordings to keep    ${n(toKeep)}`);

  if (toDelete === 0) {
    console.log("\nNothing falls outside the window. Nothing to do.");
    return;
  }
  if (toKeep === 0) {
    console.log(
      "\nREFUSING: that would delete every recording, leaving no data to test with." +
        "\nRaise --keep-months, or delete them by hand if that is really what you want.",
    );
    return;
  }

  // ---- Refuse to touch a locked month ------------------------------------
  const locked = await one("monthly_statements?select=hotel_id,period_month,status&status=eq.locked");
  if (locked.length) {
    const inRange = locked.filter((s) => s.period_month < cutoff);
    if (inRange.length) {
      console.log(
        `\nREFUSING: ${inRange.length} locked month(s) fall inside the range to delete.` +
          "\nA locked month is final and the database trigger will not allow it to change." +
          "\nUnlock them first if you genuinely want those recordings gone:",
      );
      for (const s of inRange) console.log(`    ${s.period_month}  hotel ${s.hotel_id}`);
      return;
    }
  }
  console.log(`  locked months in range      0  (safe to delete)`);

  // ---- What the deletion itself will write -------------------------------
  console.log(
    `\nNote: recordings carries an AFTER DELETE audit trigger, so this will add` +
      ` about ${toDelete} rows to audit_logs.` +
      (TRIM_AUDIT
        ? "\n      --trim-audit is set, so those audit rows will be removed afterwards."
        : "\n      Pass --trim-audit to clear them afterwards and keep History readable."),
  );

  if (!APPLY) {
    console.log("\n---\nDry run only. Re-run with --apply to perform the deletion:");
    console.log(
      `  npm run trim-demo -- --apply${KEEP_MONTHS !== 1 ? ` --keep-months=${KEEP_MONTHS}` : ""}` +
        `${TRIM_AUDIT ? " --trim-audit" : ""}`,
    );
    return;
  }

  // ---- Delete ------------------------------------------------------------
  console.log("\nDeleting...");
  const started = new Date().toISOString();

  const del = await fetch(`${URL}/rest/v1/recordings?work_date=lt.${cutoff}`, {
    method: "DELETE",
    headers: { ...H, Prefer: "return=minimal" },
  });
  if (!del.ok) throw new Error(`delete failed: ${del.status} ${await del.text()}`);
  console.log("  recordings deleted");

  if (TRIM_AUDIT) {
    const a = await fetch(
      `${URL}/rest/v1/audit_logs?table_name=eq.recordings&action=eq.DELETE&changed_at=gte.${started}`,
      { method: "DELETE", headers: { ...H, Prefer: "return=minimal" } },
    );
    console.log(a.ok ? "  audit rows for this delete removed" : `  audit trim failed: ${a.status}`);
  }

  // ---- Verify ------------------------------------------------------------
  console.log("\nAfter");
  const after = {};
  for (const t of ["hotels", "employees", "devices", "hourly_rates", "recordings", "audit_logs"]) {
    after[t] = await count(`${t}?select=id&limit=1`);
  }
  for (const [t, c] of Object.entries(after)) {
    const d = c - before[t];
    console.log(`  ${t.padEnd(14)} ${n(c)}   ${d === 0 ? "unchanged" : d > 0 ? `+${d}` : `${d}`}`);
  }

  const leftover = await count(`recordings?select=id&work_date=lt.${cutoff}`);
  console.log(
    leftover === 0
      ? `\nDone. No recording remains before ${cutoff}.`
      : `\nWARNING: ${leftover} recordings before ${cutoff} are still present.`,
  );
  for (const t of ["hotels", "employees", "devices", "hourly_rates"]) {
    if (after[t] !== before[t]) console.log(`WARNING: ${t} changed, which it should not have.`);
  }
}

main().catch((e) => {
  console.error("\nFailed:", e.message);
  process.exit(1);
});
