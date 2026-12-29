#!/usr/bin/env node
// =====================================================================
// Hotel and Niyojan ERP CRM - create the logins (Final Documentation, 11)
//
// Run this ONCE after schema.sql, with the secret key in the environment:
//
//   SUPABASE_URL=https://xxxx.supabase.co \
//   SUPABASE_SECRET_KEY=sb_secret_... \
//   LOGIN_DOMAIN=niyojan-demo.com \
//   node scripts/setup_demo_logins.mjs
//
// It creates the Super Admin, the Niyojan login and one demo hotel, links
// each login to its role, and prints the passwords ONCE. Nothing writes a
// password to disk: copy them into a password manager straight away.
//
// To add or reset a single hotel login afterwards:
//   node scripts/setup_demo_logins.mjs HTL-0002
//
// The secret key is admin access to the whole project. It belongs in your
// shell for the length of this run and nowhere else - never in the website,
// never in .env.local, never in GitHub.
// =====================================================================

import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";

const URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const DOMAIN = (process.env.LOGIN_DOMAIN ?? "niyojan-demo.com").trim().toLowerCase();
const DAYS = Number(process.env.DEMO_DAYS ?? 30);
const HOTEL_NAME = process.env.DEMO_HOTEL_NAME ?? "Demo Hotel";
const HOTEL_RATE = Number(process.env.DEMO_HOURLY_RATE ?? 5);

function die(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

if (!URL) die("Set SUPABASE_URL to your project URL (Settings > API).");
if (!KEY) die("Set SUPABASE_SECRET_KEY to the secret key (Settings > API keys).");
if (KEY.includes("your-") || KEY.includes("xxxx")) die("SUPABASE_SECRET_KEY is still a placeholder.");
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(DOMAIN)) die(`LOGIN_DOMAIN "${DOMAIN}" is not a domain name.`);
if (!Number.isFinite(DAYS) || DAYS < 1) die("DEMO_DAYS must be a whole number of days.");

const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// A password you can read out over the phone and still not guess.
const ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newPassword = () =>
  Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("") + "-" + randomInt(10, 99);

const expiryFor = (days) =>
  days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();

async function findUser(email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) die(`Could not list the logins: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

// Creates the login if it is new, resets its password if it already exists.
async function upsertLogin(email, fullName) {
  const password = newPassword();
  const existing = await findUser(email);

  if (existing) {
    const { error } = await db.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) die(`Could not reset ${email}: ${error.message}`);
    return { id: existing.id, email, password, created: false };
  }

  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) die(`Could not create ${email}: ${error.message}`);
  return { id: data.user.id, email, password, created: true };
}

async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) die(`${name} failed: ${error.message}`);
  return data;
}

async function link(user, role, { hotelId = null, fullName, demo, days }) {
  await rpc("link_login", {
    p_user_id: user.id,
    p_role: role,
    p_hotel_id: hotelId,
    p_full_name: fullName,
    p_is_demo: demo,
    p_expires_at: expiryFor(days),
  });
}

async function hotelByCode(code) {
  const { data, error } = await db
    .from("hotels")
    .select("id, hotel_code, name, login_email, currency")
    .eq("hotel_code", code.toUpperCase())
    .maybeSingle();
  if (error) die(`Could not read the hotel: ${error.message}`);
  return data;
}

// ---------------------------------------------------------------- one hotel
async function setUpHotel(hotel, rows) {
  if (!hotel.login_email) {
    await rpc("set_login_domain", { p_domain: DOMAIN });
    hotel = await hotelByCode(hotel.hotel_code);
  }
  const user = await upsertLogin(hotel.login_email.toLowerCase(), hotel.name);
  await link(user, "hotel_admin", {
    hotelId: hotel.id,
    fullName: hotel.name,
    demo: true,
    days: DAYS,
  });
  rows.push({
    Login: `${hotel.hotel_code} (hotel)`,
    Email: user.email,
    Password: user.password,
    Expires: `${DAYS} days`,
  });
  return hotel;
}

// ---------------------------------------------------------------------- run
const only = process.argv[2];
const rows = [];

if (only) {
  const hotel = await hotelByCode(only);
  if (!hotel) die(`No hotel has the ID ${only.toUpperCase()}. Add it in the CRM first.`);
  await setUpHotel(hotel, rows);
} else {
  // 1. The login domain, so every hotel and employee gets an email address.
  await rpc("set_login_domain", { p_domain: DOMAIN });

  // 2. The Super Admin. This one never expires.
  const admin = await upsertLogin(`admin@${DOMAIN}`, "Super Admin");
  await link(admin, "super_admin", { fullName: "Super Admin", demo: false, days: null });
  rows.push({ Login: "Super Admin", Email: admin.email, Password: admin.password, Expires: "never" });

  // 3. Niyojan. IDs and hours only - no names, no amounts.
  const niyojan = await upsertLogin(`niyojan@${DOMAIN}`, "Niyojan");
  await link(niyojan, "niyojan", { fullName: "Niyojan", demo: true, days: DAYS });
  rows.push({ Login: "Niyojan", Email: niyojan.email, Password: niyojan.password, Expires: `${DAYS} days` });

  // 4. One demo hotel with an hourly rate, so the screens have something to show.
  let hotel = (
    await db
      .from("hotels")
      .select("id, hotel_code, name, login_email, currency")
      .eq("name", HOTEL_NAME)
      .maybeSingle()
  ).data;

  if (!hotel) {
    const { data, error } = await db
      .from("hotels")
      .insert({ name: HOTEL_NAME, status: "active", email: `hello@${DOMAIN}` })
      .select("id, hotel_code, name, login_email, currency")
      .single();
    if (error) die(`Could not create the demo hotel: ${error.message}`);
    hotel = data;
  }

  hotel = await setUpHotel(hotel, rows);
  await rpc("set_hourly_rate", { p_hotel_id: hotel.id, p_rate: HOTEL_RATE });
}

// -------------------------------------------------------------------- print
console.log(`\n  Logins created on ${URL}\n`);
console.table(rows);
console.log(`
  These passwords are shown once and are stored nowhere. Copy them into a
  password manager now.

  Next:
    1. Authentication > Sign In / Providers: turn OFF "Allow new users to sign up".
    2. Put the project URL and the publishable (anon) key in web/.env.local.
    3. npm run dev, then sign in at http://localhost:3000/login
`);
