#!/usr/bin/env node
// =====================================================================
// Exercises ingest_employees against the live database, then cleans up.
//
//   node --env-file=.env.db scripts/test_employee_import.mjs
//
// It creates a throwaway hotel, imports into it, checks what came back, and
// deletes everything it made. It does not touch your real hotels.
// =====================================================================

import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
if (!URL || !KEY) {
  console.error("\n  Need SUPABASE_URL and SUPABASE_SECRET_KEY (try --env-file=.env.db).\n");
  process.exit(1);
}

const db = createClient(URL, KEY, { auth: { persistSession: false } });

let pass = 0;
let fail = 0;
const ok = (name, cond, got) => {
  if (cond) {
    pass++;
    console.log(`  PASS ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}`, got === undefined ? "" : JSON.stringify(got));
  }
};

const rpc = async (name, args) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
};

const NAME = `ZZ Import Test ${Date.now()}`;
let hotelId = null;

try {
  // ---- a hotel of its own, so nothing real is touched
  const { data: hotel, error: he } = await db
    .from("hotels")
    .insert({ name: NAME, status: "active" })
    .select("id, hotel_code")
    .single();
  if (he) throw new Error(`could not make the test hotel: ${he.message}`);
  hotelId = hotel.id;
  console.log(`\n  Test hotel ${hotel.hotel_code}\n`);

  // ---- 1. a clean import
  const rows = [
    { full_name: "Aarav Test", phone: "+1 555 0001", email: "aarav.test@example.com", job_title: "Front desk", joined_on: "2026-03-01" },
    { full_name: "Bhavna Test", phone: null, email: null, job_title: "Housekeeping", joined_on: null },
    { full_name: "Chirag Test", phone: "+1 555 0003", email: "chirag.test@example.com", job_title: null, joined_on: "2026-04-15" },
  ];
  const r1 = await rpc("ingest_employees", { p_hotel_id: hotelId, p_rows: rows });
  ok("3 received", r1.rows_received === 3, r1);
  ok("3 saved", r1.rows_saved === 3, r1);
  ok("0 skipped, 0 failed", r1.rows_skipped === 0 && r1.rows_failed === 0, r1);
  ok("IDs generated", r1.added.length === 3 && /^EMP-\d{4}-\d{3}$/.test(r1.added[0].employee_code), r1.added);

  // ---- 2. the same file twice adds nobody twice
  const r2 = await rpc("ingest_employees", { p_hotel_id: hotelId, p_rows: rows });
  ok("re-run saves nothing", r2.rows_saved === 0, r2);
  ok("re-run skips all 3", r2.rows_skipped === 3, r2);

  // ---- 3. a nameless row fails, the good one beside it still goes in
  const r3 = await rpc("ingest_employees", {
    p_hotel_id: hotelId,
    p_rows: [{ full_name: "", email: "nobody@example.com" }, { full_name: "Divya Test" }],
  });
  ok("bad row counted as failed", r3.rows_failed === 1, r3);
  ok("good row still saved", r3.rows_saved === 1, r3);
  ok("the reason is reported", (r3.problems[0]?.reason ?? "").length > 0, r3.problems);

  // ---- 4. an email already used elsewhere is a duplicate, not a crash
  const r4 = await rpc("ingest_employees", {
    p_hotel_id: hotelId,
    p_rows: [{ full_name: "Different Name Entirely", email: "aarav.test@example.com" }],
  });
  ok("duplicate email skipped", r4.rows_skipped === 1 && r4.rows_failed === 0, r4);

  // ---- 5. what actually landed
  const { data: saved } = await db
    .from("employees")
    .select("employee_code, full_name, status, job_title, joined_on, login_email")
    .eq("hotel_id", hotelId)
    .order("employee_code");
  ok("4 employees in the hotel", saved?.length === 4, saved?.length);
  ok("all pending", (saved ?? []).every((e) => e.status === "pending"), saved?.map((e) => e.status));
  ok("details kept", saved?.[0]?.job_title === "Front desk", saved?.[0]);
  ok("date kept", saved?.[0]?.joined_on === "2026-03-01", saved?.[0]?.joined_on);
  ok(
    "login email has no personal name in it",
    (saved ?? []).every((e) => !e.login_email || !/aarav|bhavna|chirag|divya/i.test(e.login_email)),
    saved?.map((e) => e.login_email),
  );

  // ---- 6. employee rates: own rate, then back to the hotel rate
  await rpc("set_hourly_rate", { p_hotel_id: hotelId, p_rate: 5 });
  const empId = (saved ?? [])[0] && (await db.from("employees").select("id").eq("hotel_id", hotelId).order("employee_code").limit(1).single()).data.id;
  await rpc("set_hourly_rate", { p_hotel_id: hotelId, p_rate: 9, p_employee_id: empId });

  let rates = await rpc("employee_rates", { p_hotel_id: hotelId });
  const mine = rates.find((r) => r.employee_id === empId);
  const other = rates.find((r) => r.employee_id !== empId);
  ok("own rate shows as own", Number(mine.hourly_rate) === 9 && Number(mine.own_rate) === 9, mine);
  ok("others inherit the hotel rate", Number(other.hourly_rate) === 5 && other.own_rate === null, other);

  await rpc("clear_hourly_rate", { p_hotel_id: hotelId, p_employee_id: empId });
  rates = await rpc("employee_rates", { p_hotel_id: hotelId });
  const after = rates.find((r) => r.employee_id === empId);
  ok("back to the hotel rate", Number(after.hourly_rate) === 5 && after.own_rate === null, after);
} catch (e) {
  fail++;
  console.log(`\n  THREW: ${e.message}`);
} finally {
  if (hotelId) {
    await db.from("hourly_rates").delete().eq("hotel_id", hotelId);
    await db.from("employees").delete().eq("hotel_id", hotelId);
    await db.from("hotels").delete().eq("id", hotelId);
    console.log("\n  Test hotel and its employees deleted.");
  }
  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
}
