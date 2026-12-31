/**
 * Demo data for TVT-CRM: three hotels with employees, devices, rates, three
 * months of recorded hours, and two referral partners, so every screen has
 * something real to show.
 *
 *   node --env-file=.env.local scripts/seed_demo_data.mjs
 *   node --env-file=.env.local scripts/seed_demo_data.mjs --remove
 *
 * It uses SUPABASE_SECRET_KEY, which bypasses Row Level Security, so it can
 * write the tables directly rather than going through the Super Admin
 * functions. That key must never reach the browser.
 *
 * Everything it writes is tagged by hotel name (see DEMO_HOTELS), and --remove
 * deletes exactly those hotels and everything hanging off them, in the order
 * the foreign keys allow. Nothing else is touched.
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
if (!URL || !KEY) {
  console.error("Need SUPABASE_URL and SUPABASE_SECRET_KEY. Run with --env-file=.env.local");
  process.exit(1);
}
const db = createClient(URL, KEY, { auth: { persistSession: false } });
const REMOVE = process.argv.includes("--remove");

/** Deterministic, so running this twice describes the same hotels. */
let _s = 20261231;
const rnd = () => ((_s = (_s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

/** Local calendar date as YYYY-MM-DD. Never toISOString: it shifts the day. */
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const DEMO_HOTELS = [
  {
    name: "Seaside Residency",
    city: "Mumbai", state: "Maharashtra", country: "India", postal_code: "400050",
    phone: "+91 22 5550 1188", currency: "USD",
    rate: 140, fee: 18,
    owner: { full_name: "Meera Kulkarni", phone: "+91 98200 11223", email: "owner@seaside.example" },
    staff: ["Arun Pawar", "Divya Shetty", "Imran Qureshi", "Kavita Rane", "Sandeep More"],
    devices: 3,
  },
  {
    name: "Hilltop Grand",
    city: "Pune", state: "Maharashtra", country: "India", postal_code: "411001",
    phone: "+91 20 4410 7722", currency: "USD",
    rate: 165, fee: 20,
    owner: { full_name: "Rohit Deshpande", phone: "+91 99700 44556", email: "owner@hilltop.example" },
    staff: ["Pooja Jadhav", "Nikhil Bhosale", "Sara Pinto", "Yash Kulkarni"],
    devices: 2,
  },
  {
    name: "Riverside Inn",
    city: "Surat", state: "Gujarat", country: "India", postal_code: "395003",
    phone: "+91 261 330 9100", currency: "USD",
    rate: 125, fee: 15,
    owner: { full_name: "Hiren Patel", phone: "+91 90990 77881", email: "owner@riverside.example" },
    staff: ["Jigna Shah", "Ketan Desai", "Mitali Joshi", "Ronak Trivedi", "Vipul Mehta", "Aarti Solanki"],
    devices: 3,
  },
];

const DEMO_PARTNERS = [
  { name: "Westline Hospitality Partners", contact_name: "Farah Siddiqui",
    email: "farah@westline.example", phone: "+91 98111 20304", hotels: ["Seaside Residency", "Riverside Inn"], pct: 6 },
  { name: "Anchor Referrals", contact_name: "Dev Menon",
    email: "dev@anchor.example", phone: "+91 97555 60708", hotels: ["Hilltop Grand"], pct: 8 },
];

const JOBS = ["Housekeeping", "Front desk", "Kitchen", "Maintenance", "Security", "Steward"];
const MODELS = ["Redmi 12", "Galaxy A14", "Moto G54", "Redmi 10A"];

const die = (where, error) => {
  if (!error) return;
  console.error(`\n${where}: ${error.message ?? error}`);
  process.exit(1);
};

async function demoHotelIds() {
  const { data, error } = await db
    .from("hotels").select("id, name, hotel_code")
    .in("name", DEMO_HOTELS.map((h) => h.name));
  die("Looking up the demo hotels", error);
  return data ?? [];
}

async function remove() {
  const hotels = await demoHotelIds();
  if (hotels.length === 0) {
    console.log("No demo hotels found. Nothing to remove.");
    return;
  }
  const ids = hotels.map((h) => h.id);
  console.log(`Removing ${hotels.length} demo hotel(s): ${hotels.map((h) => h.hotel_code).join(", ")}`);

  // Children before parents: every one of these points at hotels.
  for (const t of ["device_assignments", "recordings", "daily_amounts", "hourly_rates",
                   "monthly_statements", "hotel_partners", "hotel_owners", "devices", "employees"]) {
    const { error } = await db.from(t).delete().in("hotel_id", ids);
    if (error && !/does not exist/i.test(error.message)) die(`Clearing ${t}`, error);
  }
  die("Removing hotels", (await db.from("hotels").delete().in("id", ids)).error);

  const { data: parts } = await db
    .from("referral_partners").select("id").in("name", DEMO_PARTNERS.map((p) => p.name));
  if (parts?.length) {
    await db.from("referral_partners").delete().in("id", parts.map((p) => p.id));
  }
  console.log("Removed.");
}

async function seed() {
  const already = await demoHotelIds();
  if (already.length) {
    console.log(`These demo hotels already exist: ${already.map((h) => h.hotel_code).join(", ")}`);
    console.log("Run with --remove first if you want them rebuilt.");
    return;
  }

  // ---- the window the hours cover: about three months back from today ----
  const today = new Date();
  const start = new Date(today);
  start.setMonth(start.getMonth() - 2);
  start.setDate(1);

  const days = [];
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0) days.push(iso(d)); // closed on Sundays
  }
  const thisMonth = iso(today).slice(0, 7);

  let totalRecordings = 0;
  const madeHotels = [];

  for (const h of DEMO_HOTELS) {
    // Hotels: employee_count / minute_app_users only exist after migration 004,
    // so they are added on a second pass that is allowed to fail.
    const base = {
      name: h.name, phone: h.phone, city: h.city, state: h.state, country: h.country,
      postal_code: h.postal_code, currency: h.currency, status: "active",
      address_line: `${between(10, 90)} ${pick(["Marine Drive", "Station Road", "Ring Road", "MG Road"])}`,
      onboarded_on: iso(new Date(today.getFullYear(), today.getMonth() - between(6, 18), between(1, 28))),
    };
    const { data: hotel, error: hErr } = await db
      .from("hotels").insert(base).select("id, hotel_code, name").single();
    die(`Creating ${h.name}`, hErr);
    madeHotels.push(hotel);

    const extra = await db.from("hotels")
      .update({ employee_count: h.staff.length + between(2, 6), minute_app_users: h.staff.length })
      .eq("id", hotel.id);
    if (extra.error) {
      console.log(`  note: employee_count / minute_app_users not set — run migration 004 first.`);
    }

    die("Owner", (await db.from("hotel_owners").insert({ hotel_id: hotel.id, ...h.owner })).error);

    // The hotel's rate, running from before the first recorded day.
    die("Hotel rate", (await db.from("hourly_rates").insert({
      hotel_id: hotel.id, employee_id: null, hourly_rate: h.rate, effective_from: days[0],
    })).error);

    const { data: emps, error: eErr } = await db.from("employees").insert(
      h.staff.map((full_name) => ({
        hotel_id: hotel.id, full_name, status: "active",
        job_title: pick(JOBS),
        phone: `+91 9${between(1000000000, 1999999999)}`.slice(0, 14),
        joined_on: iso(new Date(today.getFullYear(), today.getMonth() - between(3, 24), between(1, 28))),
      })),
    ).select("id, employee_code, full_name");
    die("Employees", eErr);

    // One employee is paid above the hotel rate, so the override path has data.
    die("Employee rate", (await db.from("hourly_rates").insert({
      hotel_id: hotel.id, employee_id: emps[0].id,
      hourly_rate: h.rate + 25, effective_from: days[0],
    })).error);

    const { data: devs, error: dErr } = await db.from("devices").insert(
      Array.from({ length: h.devices }, () => ({
        hotel_id: hotel.id, model: pick(MODELS), status: "assigned",
        serial_number: `SN-${hotel.hotel_code}-${between(100000, 999999)}`,
      })),
    ).select("id, device_code");
    die("Devices", dErr);

    die("Assignments", (await db.from("device_assignments").insert(
      devs.map((d, i) => ({
        hotel_id: hotel.id, device_id: d.id, employee_id: emps[i % emps.length].id,
        starts_on: days[0],
      })),
    )).error);

    // ---- the hours ----
    const rows = [];
    for (const [i, e] of emps.entries()) {
      for (const day of days) {
        if (rnd() < 0.12) continue;                  // a day off
        const total = between(5, 9) * 60 + pick([0, 15, 30, 45]);
        const inThisMonth = day.startsWith(thisMonth);
        let approved;
        if (inThisMonth && rnd() < 0.18) approved = null;   // not reviewed yet
        else if (rnd() < 0.14) approved = Math.round(total * (0.7 + rnd() * 0.25));
        else approved = total;
        rows.push({
          hotel_id: hotel.id, employee_id: e.id,
          device_id: devs[i % devs.length].id,
          work_date: day, total_minutes: total, approved_minutes: approved,
          source: rnd() < 0.85 ? "api" : "upload",
        });
      }
    }
    for (let i = 0; i < rows.length; i += 400) {
      die("Recordings", (await db.from("recordings").insert(rows.slice(i, i + 400))).error);
    }
    totalRecordings += rows.length;
    console.log(`  ${hotel.hotel_code}  ${hotel.name.padEnd(20)} ${emps.length} staff · ${devs.length} devices · ${rows.length} recordings`);
  }

  // ---- the money split: TVT's fee, then the referral partners ----
  let splitReady = true;
  for (const h of DEMO_HOTELS) {
    const hotel = madeHotels.find((x) => x.name === h.name);
    const r = await db.from("hotels").update({ tvt_fee_pct: h.fee }).eq("id", hotel.id);
    if (r.error) splitReady = false;
  }

  if (splitReady) {
    for (const p of DEMO_PARTNERS) {
      const { data: partner, error } = await db.from("referral_partners")
        .insert({ name: p.name, contact_name: p.contact_name, email: p.email, phone: p.phone })
        .select("id, partner_code").single();
      if (error) { splitReady = false; break; }
      for (const hn of p.hotels) {
        const hotel = madeHotels.find((x) => x.name === hn);
        await db.from("hotel_partners")
          .insert({ hotel_id: hotel.id, partner_id: partner.id, commission_pct: p.pct });
      }
      console.log(`  ${partner.partner_code}  ${p.name} — ${p.pct}% on ${p.hotels.length} hotel(s)`);
    }
  }
  if (!splitReady) {
    console.log("  note: the fee and referral partner could not be set — run migration 001 first.");
  }

  console.log(`\nDone. ${madeHotels.length} hotels, ${totalRecordings} recordings, ${days[0]} to ${days[days.length - 1]}.`);
  console.log("To take it all out again:  node --env-file=.env.local scripts/seed_demo_data.mjs --remove");
}

await (REMOVE ? remove() : seed());
