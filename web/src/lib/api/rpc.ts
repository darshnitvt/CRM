import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ApprovalStatus,
  EmployeeStatus,
  MonthStatus,
} from "@/lib/database.types";

/**
 * The 22 database functions of section 8.1, in one place.
 *
 * The documentation names every function and says who may call it and what it
 * does, but not its exact argument names or return shape. The signatures below
 * follow the naming the schema already uses elsewhere (p_hotel_id, p_month,
 * p_from, p_to). If the applied SQL differs, this is the ONLY file to change:
 * no screen calls supabase.rpc() directly.
 */

// ---------- Return shapes ----------

export type EmployeeRateRow = {
  employee_id: string;
  employee_code: string;
  full_name: string;
  status: EmployeeStatus;
  /** What this employee is paid at: their own rate, or the hotel's. */
  hourly_rate: number | null;
  /** Set only when the employee has a rate of their own. */
  own_rate: number | null;
};

export type EmployeeIngestResult = {
  rows_received: number;
  rows_saved: number;
  /** Already in the system: same name in this hotel, or the same email anywhere. */
  rows_skipped: number;
  rows_failed: number;
  added: { employee_code: string; full_name: string }[];
  problems: { row: Record<string, unknown>; reason: string }[];
};

export type DailyAmountRow = {
  employee_id: string;
  employee_code: string;
  full_name: string;
  work_date: string;
  total_minutes: number;
  approved_minutes: number;
  hourly_rate: number | null;
  amount: number;
  is_locked: boolean;
};

export type MonthlyAmount = {
  hotel_id: string;
  hotel_code: string;
  period_month: string;
  status: MonthStatus;
  currency: string;
  total_minutes: number;
  approved_minutes: number;
  total_amount: number;
  /** Open months are an estimate; locked months are final. */
  is_final: boolean;
  days: Array<{
    work_date: string;
    total_minutes: number;
    approved_minutes: number;
    amount: number;
  }>;
};

export type PerformanceReport = {
  hotel_id: string;
  hotel_code: string;
  period_month: string;
  total_minutes: number;
  approved_minutes: number;
  approval_rate: number;
  days_recorded: number;
  employees: Array<{
    employee_id: string;
    employee_code: string;
    full_name: string;
    total_minutes: number;
    approved_minutes: number;
    approval_rate: number;
    days_recorded: number;
  }>;
  /** Last 6 months, oldest first. */
  trend: Array<{
    period_month: string;
    total_minutes: number;
    approved_minutes: number;
    approval_rate: number;
    amount: number;
  }>;
};

export type HotelPerformanceRow = {
  hotel_id: string;
  hotel_code: string;
  name: string;
  total_minutes: number;
  approved_minutes: number;
  approval_rate: number;
  amount: number;
  currency: string;
  previous_amount: number | null;
};

export type SuperAdminDashboard = {
  period_month: string;
  hotels: number;
  employees_pending: number;
  total_minutes: number;
  approved_minutes: number;
  amount: number;
  import_errors: number;
};

export type IngestResult = {
  batch_id: string;
  rows_received: number;
  rows_saved: number;
  rows_failed: number;
};

/** One row as the upload and the Minute API both present it (sections 5.1 and 5.4). */
export type IngestRow = {
  recording_id?: string | null;
  employee_code: string;
  device_code?: string | null;
  work_date: string;
  total_minutes: number;
  approved_minutes?: number | null;
};

// ---------- Calls ----------

type DB = SupabaseClient;

/** Unwraps a Supabase rpc result, turning an error into a thrown Error. */
async function call<T>(promise: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data as T;
}

/**
 * The Niyojan report: a date and the approved hours for it, and nothing else.
 *
 * Migration 007 cut this down from six columns. The codes it used to carry
 * (TVT-HPGD-EMP01) name the hotel in their first four letters, and one row per
 * employee per day also disclosed how many people a hotel employs. Adding any
 * field back here undoes that, and is the one change this type must never take.
 */
export type ReportIdRow = {
  work_date: string;
  approved_hours: number;
};

export type ReportHoursRow = {
  work_date: string;
  hotel_id: string;
  hotel_code: string;
  hotel_name: string;
  employees: number;
  total_hours: number;
  approved_hours: number;
  approval_rate: number;
};

// ---------- Financial analysis ----------
//
// One hotel's money, split three ways. The split itself is computed in the
// database (financial_analysis and financial_trend) so that this file, the
// charts, the tables and the exports can never disagree about it.

export type FinancialRow = {
  hotel_id: string;
  hotel_code: string;
  hotel_name: string;
  currency: string;
  approved_hours: number;
  /** What the hotel earns: approved hours x its hourly rate. */
  hotel_amount: number;
  tvt_fee_pct: number;
  /** What TVT charges on that amount. */
  tvt_fee: number;
  partner_id: string | null;
  partner_code: string | null;
  partner_name: string | null;
  commission_pct: number;
  /** What the referral partner takes, out of TVT's fee. */
  partner_commission: number;
  /** tvt_fee - partner_commission. */
  tvt_net: number;
};

export type FinancialTrendRow = {
  period_month: string;
  hotel_amount: number;
  tvt_fee: number;
  partner_commission: number;
  tvt_net: number;
};

export type PartnerTotalRow = {
  partner_id: string;
  partner_code: string;
  partner_name: string;
  hotels: number;
  hotel_amount: number;
  commission: number;
};

export type ReferralPartnerRow = {
  partner_id: string;
  partner_code: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  hotels: number;
};

export type HotelAmountRow = {
  hotel_id: string;
  hotel_code: string;
  hotel_name: string;
  city: string | null;
  currency: string;
  status: "active" | "suspended" | "closed";
  employees: number;
  hourly_rate: number | null;
  total_minutes: number;
  approved_minutes: number;
  approval_rate: number;
  amount: number;
  /** Calendar months inside the period that are already locked. */
  locked_months: number;
  total_months: number;
};

export const rpc = {
  /** IDs and hours only. This is what Niyojan is sent; it carries no names. */
  reportIds: (db: DB, args: { from: string; to: string; hotelId?: string | null }) =>
    call<ReportIdRow[]>(
      db.rpc("report_ids", {
        p_from: args.from,
        p_to: args.to,
        p_hotel_id: args.hotelId ?? null,
      }),
    ),

  /** Total hours, approved hours and the date, per hotel per day. */
  reportHours: (db: DB, args: { from: string; to: string; hotelId?: string | null }) =>
    call<ReportHoursRow[]>(
      db.rpc("report_hours", {
        p_from: args.from,
        p_to: args.to,
        p_hotel_id: args.hotelId ?? null,
      }),
    ),

  employeeRates: (db: DB, hotelId: string) =>
    call<EmployeeRateRow[]>(db.rpc("employee_rates", { p_hotel_id: hotelId })),

  clearHourlyRate: (db: DB, args: { hotelId: string; employeeId: string; from?: string }) =>
    call<void>(
      db.rpc("clear_hourly_rate", {
        p_hotel_id: args.hotelId,
        p_employee_id: args.employeeId,
        ...(args.from ? { p_from: args.from } : {}),
      }),
    ),

  ingestEmployees: (db: DB, hotelId: string, rows: unknown[]) =>
    call<EmployeeIngestResult>(
      db.rpc("ingest_employees", { p_hotel_id: hotelId, p_rows: rows }),
    ),

  setHourlyRate: (
    db: DB,
    args: { hotelId: string; rate: number; employeeId?: string | null; from?: string },
  ) =>
    call<string>(
      db.rpc("set_hourly_rate", {
        p_hotel_id: args.hotelId,
        p_rate: args.rate,
        p_employee_id: args.employeeId ?? null,
        ...(args.from ? { p_from: args.from } : {}),
      }),
    ),

  setLoginDomain: (db: DB, domain: string) =>
    call<null>(db.rpc("set_login_domain", { p_domain: domain })),

  linkLogin: (db: DB, args: { userId: string; role: string; hotelId?: string | null }) =>
    call<null>(
      db.rpc("link_login", {
        p_user_id: args.userId,
        p_role: args.role,
        p_hotel_id: args.hotelId ?? null,
      }),
    ),

  startImport: (db: DB, args: { source: "api" | "file" | "folder"; name?: string | null }) =>
    call<string>(
      db.rpc("start_import", { p_source: args.source, p_name: args.name ?? null }),
    ),

  ingestRecordings: (
    db: DB,
    args: { rows: IngestRow[]; batchId?: string | null; fileId?: string | null },
  ) =>
    call<IngestResult>(
      db.rpc("ingest_recordings", {
        p_rows: args.rows,
        p_batch_id: args.batchId ?? null,
        p_file_id: args.fileId ?? null,
      }),
    ),

  finishImport: (db: DB, batchId: string) =>
    call<null>(db.rpc("finish_import", { p_batch_id: batchId })),

  dailyAmountReport: (db: DB, args: { hotelId: string; from: string; to: string }) =>
    call<DailyAmountRow[]>(
      db.rpc("daily_amount_report", {
        p_hotel_id: args.hotelId,
        p_from: args.from,
        p_to: args.to,
      }),
    ),

  monthlyAmount: (db: DB, args: { hotelId: string; month: string }) =>
    call<MonthlyAmount>(
      db.rpc("monthly_amount", { p_hotel_id: args.hotelId, p_month: args.month }),
    ),

  lockMonth: (db: DB, args: { hotelId: string; month: string }) =>
    call<string>(db.rpc("lock_month", { p_hotel_id: args.hotelId, p_month: args.month })),

  unlockMonth: (db: DB, args: { hotelId: string; month: string }) =>
    call<null>(db.rpc("unlock_month", { p_hotel_id: args.hotelId, p_month: args.month })),


  performanceReport: (db: DB, args: { hotelId: string; month: string }) =>
    call<PerformanceReport>(
      db.rpc("performance_report", { p_hotel_id: args.hotelId, p_month: args.month }),
    ),

  performanceByHotel: (db: DB, month: string) =>
    call<HotelPerformanceRow[]>(db.rpc("performance_by_hotel", { p_month: month })),

  // ---------- Financial analysis ----------

  /** One row per hotel: hotel money, TVT fee, partner commission, TVT net. */
  financialAnalysis: (db: DB, args: { from: string; to: string; hotelId?: string | null }) =>
    call<FinancialRow[]>(
      db.rpc("financial_analysis", {
        p_from: args.from,
        p_to: args.to,
        p_hotel_id: args.hotelId ?? null,
      }),
    ),

  /** The same three numbers month by month. */
  financialTrend: (db: DB, args: { from: string; to: string; hotelId?: string | null }) =>
    call<FinancialTrendRow[]>(
      db.rpc("financial_trend", {
        p_from: args.from,
        p_to: args.to,
        p_hotel_id: args.hotelId ?? null,
      }),
    ),

  /** What each referral partner earned, across all of their hotels. */
  financialByPartner: (db: DB, args: { from: string; to: string }) =>
    call<PartnerTotalRow[]>(
      db.rpc("financial_by_partner", { p_from: args.from, p_to: args.to }),
    ),

  referralPartners: (db: DB) =>
    call<ReferralPartnerRow[]>(db.rpc("referral_partner_list")),

  saveReferralPartner: (
    db: DB,
    args: {
      name: string;
      id?: string | null;
      contactName?: string | null;
      email?: string | null;
      phone?: string | null;
      isActive?: boolean;
      notes?: string | null;
    },
  ) =>
    call<string>(
      db.rpc("save_referral_partner", {
        p_name: args.name,
        p_id: args.id ?? null,
        p_contact_name: args.contactName ?? null,
        p_email: args.email ?? null,
        p_phone: args.phone ?? null,
        p_is_active: args.isActive ?? true,
        p_notes: args.notes ?? null,
      }),
    ),

  setHotelPartner: (db: DB, args: { hotelId: string; partnerId: string; commissionPct: number }) =>
    call<null>(
      db.rpc("set_hotel_partner", {
        p_hotel_id: args.hotelId,
        p_partner_id: args.partnerId,
        p_commission_pct: args.commissionPct,
      }),
    ),

  clearHotelPartner: (db: DB, hotelId: string) =>
    call<null>(db.rpc("clear_hotel_partner", { p_hotel_id: hotelId })),

  setTvtFee: (db: DB, args: { hotelId: string; pct: number }) =>
    call<null>(db.rpc("set_tvt_fee", { p_hotel_id: args.hotelId, p_pct: args.pct })),

  /**
   * Change a hotel's ID. The database generates TVT-SERY-2501 on insert; this is
   * the only way to replace it. set_hotel_code checks the shape, that no other
   * hotel holds the code, and that no other hotel holds its four letters, so a
   * clash comes back as an error rather than overwriting anything. It returns
   * the code as stored, which is upper-cased and trimmed.
   */
  setHotelCode: (db: DB, args: { hotelId: string; code: string }) =>
    call<string>(db.rpc("set_hotel_code", { p_hotel_id: args.hotelId, p_code: args.code })),

  /** Every hotel's hours and money over any period, for the Amounts list. */
  hotelAmounts: (db: DB, args: { from: string; to: string }) =>
    call<HotelAmountRow[]>(db.rpc("hotel_amounts", { p_from: args.from, p_to: args.to })),

  dashboardSuperAdmin: (db: DB, month: string) =>
    call<SuperAdminDashboard>(db.rpc("dashboard_super_admin", { p_month: month })),
};
