# Hotel and Niyojan ERP CRM - web app

One Next.js application with three dashboards: Super Admin, Hotel Admin and Niyojan.
Built to the stack in section 6 of the Final Documentation.

## Status: stages 1 to 6 built

| Stage | What it covers | Where |
| --- | --- | --- |
| 1 | Login, role-based routing, dashboard layout | `app/login`, `app/page.tsx`, `lib/access.ts`, `lib/auth.ts` |
| 2 | Hotels, owners, employee approval, devices, assignments, hourly rates | `app/admin/hotels`, `app/admin/employees`, `app/admin/devices` |
| 3 | Hours by upload, folder or typing; error list; daily and monthly amounts; lock and unlock | `app/admin/hours`, `app/admin/amounts`, `lib/import/parse.ts` |
| 4 | Hotel and Niyojan dashboards; tickets with forwarding | `app/hotel`, `app/niyojan`, `components/tickets` |
| 5 | Referrals and commission, performance reports, history | `app/admin/referrals`, `app/admin/performance`, `components/history-view.tsx` |
| 6 | Minute app connection: status, open questions, manual fetch | `app/admin/connection` |

**The database is not built.** Every screen is written against the schema in sections 7
and 8 of the Final Documentation, but the SQL for it has not been supplied. See
"What this is written against" below before running anything.

## Setup

1. Create a Supabase project (the free plan is enough), then open **SQL Editor**,
   paste all of [`../schema.sql`](../schema.sql) and run it. It creates the 20 tables,
   13 enums, 22 functions, Row Level Security on every table, and the private
   `hour-files` Storage bucket.
2. **Authentication > Sign In / Providers**: turn **off** "Allow new users to sign up".
   Only the Super Admin issues logins.
3. Create the logins (section 11). The secret key goes in your shell for this one run
   and nowhere else:

   ```bash
   SUPABASE_URL=https://xxxx.supabase.co \
   SUPABASE_SECRET_KEY=sb_secret_... \
   LOGIN_DOMAIN=niyojan-demo.com \
   node scripts/setup_demo_logins.mjs
   ```

   It prints a table of logins, emails, passwords and expiry dates. **The passwords
   are shown once and stored nowhere** - copy them into a password manager. To add or
   reset one hotel login later: `node scripts/setup_demo_logins.mjs HTL-0002`.

   Optional: `DEMO_DAYS` (default 30), `DEMO_HOTEL_NAME`, `DEMO_HOURLY_RATE`.
4. Configure this app:

   ```bash
   cp .env.local.example .env.local
   ```

   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from
   Project Settings, API. Until both are set, every dashboard sends you to the login
   screen, which says what is missing instead of failing.

   `SUPABASE_SECRET_KEY` is never used here. It belongs only to the setup script and
   Edge Functions, and must never reach the browser bundle.

5. Run it:

   ```bash
   npm install
   npm run dev
   ```

## What this is written against

The Final Documentation describes 20 tables, 13 enum types and 22 database functions.
The SQL file supplied with it (`hotel_niyojan_erp_crm_schema.sql`) is an **older
revision** that does not match - section 10.1 of the documentation says as much, and
tells you to run `hotel_niyojan_erp_crm_schema (1).sql` instead. That file has not been
supplied.

So [`../schema.sql`](../schema.sql) was written from sections 7 to 9 of the
documentation to match this app exactly: the same 20 tables, the same 13 enums, and
all 22 functions with the argument names and return shapes that `lib/api/rpc.ts`
calls. Its syntax and every PL/pgSQL body were checked with the PostgreSQL parser, but
it has never been run against a live database - the first real test is pasting it into
the SQL Editor. If anything there fails, fix `schema.sql`, not the app.

Two things are written from the documentation rather than from a database:

- **`lib/database.types.ts`** - the 20 tables and 13 enums, column for column from
  section 7.5. Replace it with `supabase gen types typescript` output once the schema
  is applied; the names match, so it should be a drop-in replacement.
- **`lib/api/rpc.ts`** - all 22 functions from section 8.1. The documentation names
  each function and says who may call it, but not its argument names or return shape.
  Those are inferred, following the naming the schema already uses (`p_hotel_id`,
  `p_month`, `p_from`, `p_to`).

**No screen calls `supabase.rpc()` directly.** If the applied SQL differs, `lib/api/rpc.ts`
is the only file to change.

Differences between the two revisions, for reference:

| Final Documentation | Supplied (older) SQL |
| --- | --- |
| `monthly_statements`, `daily_amounts`, `referral_commissions` | `billing_periods`, `daily_charges`, `invoices`, `invoice_items` |
| `import_batches`, `import_files`, `import_errors`, `app_settings` | `api_sync_runs`, `api_sync_errors` |
| Payroll and invoices out of scope (section 1.6) | `payroll_runs`, `payroll_items`, `invoices` present |
| `recording_source` is `api, upload, manual` | `api, manual` |
| `lock_month`, `monthly_amount`, `commission_report`, `start_import`, `finish_import` | `lock_billing_period`, `monthly_costing`, `generate_invoice`, ... |
| **The CRM pays the hotel** | Hotel is billed; referral appears on its invoice |

## How access is decided

`lib/access.ts` holds `evaluateAccess`, the one function that decides whether a profile
may use the CRM. It refuses, in order:

| Check | Reason shown |
| --- | --- |
| No row in `profiles` | This login is not set up |
| `is_active` is false | This login has been blocked |
| `access_expires_at` has passed | This demo login has ended |
| `hotel_admin` with no hotel | No hotel linked to this login |
| Hotel `status` is not `active` | This hotel is not active |

A refused login is signed out by `/auth/denied` (a Server Component may not write
cookies) and returned to the login screen with the reason. A valid login that opens
another role's URL is sent to its own dashboard, not to an error.

Guarding happens in the three dashboard layouts, on the server. `src/proxy.ts` refreshes
the session cookie and turns away requests with no session, so an unauthenticated
request gets a real redirect rather than an empty streamed shell. The proxy is never the
only guard.

`loadAccess` reads cookies before any early return. That keeps every dashboard out of
the prerender: without it, a build with no environment variables bakes a
"redirect to /login" into each one.

## The privacy boundary

Niyojan has no table access to hotels, employees, devices or recordings. Its three
screens read through `niyojan_ids`, `niyojan_recordings` and `niyojan_tickets` only, and
raise tickets through `niyojan_raise_ticket`. A forwarded ticket shows Niyojan a note
written by the Super Admin, never the hotel's own words, which may contain names.

## Uploading hours

`lib/import/parse.ts` implements section 5. It accepts the column names and aliases of
5.1, parses CSV with Papa Parse and Excel with SheetJS, and applies the rules of 5.3:
unsupported file types are **skipped** rather than failed, every file is SHA-256
checksummed so the same file cannot be loaded twice, and bad rows are listed with a
reason while the good rows still save.

The parsing is pure and covered by a script you can run directly:

```bash
node --experimental-strip-types <path-to>/ptest2.mts
```

It checks the exact template from section 5.2, the alias headers, each rejection reason,
the skip rule and the checksum rule.

## Charts

`components/charts/theme.ts` carries the two series colours, validated with the data-viz
palette validator (`#257de0`, `#f47230`): lightness band, chroma floor, CVD separation
and normal-vision floor all pass. The orange sits at 2.88:1 on white, which carries a
contrast warning, so **every chart also offers a table view** of the same numbers -
that is the relief the warning requires, and it is how the figures stay readable without
colour.

Hours and money are never put on one plot with two y-axes; they are separate charts.

## Layout

```
src/
  proxy.ts                  Session refresh and the first redirect
  app/
    page.tsx                Reads the role and sends the user to their dashboard
    login/                  Login screen and form
    auth/denied/            Signs out a refused login and explains why
    admin/ hotel/ niyojan/  One layout and page set per role
  components/
    app-shell.tsx           Sidebar, role accent, demo expiry banner
    data-table.tsx          TanStack Table: sorting, search, paging
    charts/                 Validated palette, chart frame with table view
    tickets/                Thread and raise-ticket dialog, shared by all roles
    ui/                     shadcn/ui-style primitives
  lib/
    access.ts               evaluateAccess and the refusal messages
    auth.ts                 loadAccess and requireRole
    api/rpc.ts              All 22 database functions, in one place
    database.types.ts       The 20 tables and 13 enums
    import/parse.ts         CSV and Excel upload rules
    format.ts               Minutes to hours, money, dates, approval rate
```

Each role has its own sidebar colour, so it is always clear which dashboard is open.

## Checks

```bash
npx tsc --noEmit   # types
npm run lint       # eslint
npm run build      # production build
```

All three pass. 7 lint warnings remain, all from TanStack Table's incompatibility with
the React Compiler and from deliberate dependency-list suppressions.

## Still to build

- The database itself, and `setup_demo_logins.mjs`.
- The `minute-sync` Edge Function. The Minute app connection screen calls it and
  reports plainly when it is not deployed; section 9 lists what must be confirmed
  with the app's owner first.
- Playwright tests for the three logins, and Sentry (section 10.3).
