#!/usr/bin/env node
// =====================================================================
// Run a .sql file against the Supabase database from the terminal, instead
// of pasting it into the SQL Editor.
//
//   $env:DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres"
//   node scripts/apply_sql.mjs ../schema.sql
//
// Connection string: the dashboard's "Connect" button, Session pooler or
// Direct connection (port 5432, not 6543 - a schema needs one session).
// The password is the database password you set when creating the project;
// if it is lost, Settings > Database > Reset database password.
//
// With no file it prints what the database thinks each function looks like,
// which is the quickest way to tell whether a fix actually landed:
//
//   node scripts/apply_sql.mjs --check
//
// This opens a real Postgres connection as the owner, which bypasses RLS.
// It is a tool for applying schema, not a way to look at data as a user would.
// =====================================================================

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const URL = process.env.DATABASE_URL;
if (!URL) {
  console.error("\n  Set DATABASE_URL to the connection string (Connect > Session pooler).\n");
  process.exit(1);
}
if (URL.includes(":6543")) {
  console.error("\n  That is the transaction pooler (port 6543). Use port 5432 for schema changes.\n");
  process.exit(1);
}

const arg = process.argv[2];
const client = new pg.Client({ connectionString: URL, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();
} catch (e) {
  console.error(`\n  Could not connect: ${e.message}\n`);
  process.exit(1);
}

try {
  if (!arg || arg === "--check") {
    const { rows } = await client.query(`
      select p.proname as name,
             pg_get_function_identity_arguments(p.oid) as args,
             length(p.prosrc) as body_chars
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
       order by p.proname`);
    console.log(`\n  ${rows.length} functions in public (the documentation lists 22)\n`);
    console.table(rows);

    const { rows: tables } = await client.query(`
      select count(*)::int as tables from pg_tables where schemaname = 'public'`);
    const { rows: policies } = await client.query(`
      select count(*)::int as policies from pg_policies where schemaname = 'public'`);
    console.log(`  tables: ${tables[0].tables}   policies: ${policies[0].policies}\n`);
  } else {
    const path = resolve(process.cwd(), arg);
    const sql = await readFile(path, "utf8");
    console.log(`\n  Running ${path} (${sql.length} characters)...`);
    await client.query(sql);
    console.log("  Done.\n");
  }
} catch (e) {
  // Postgres says exactly where it stopped; pass that straight through.
  console.error(`\n  FAILED: ${e.message}`);
  if (e.position) {
    const sql = await readFile(resolve(process.cwd(), arg), "utf8").catch(() => "");
    const upto = sql.slice(0, Number(e.position));
    console.error(`  at line ${upto.split("\n").length}: ${upto.split("\n").pop()?.trim()}`);
  }
  if (e.hint) console.error(`  hint: ${e.hint}`);
  console.error("");
  process.exit(1);
} finally {
  await client.end();
}
