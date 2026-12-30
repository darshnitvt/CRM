import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ApprovalStatus,
  EmployeeStatus,
  MonthStatus,
  TicketPriority,
  TicketStatus,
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

export type NiyojanRecordingRow = {
  hotel_code: string;
  employee_code: string;
  device_code: string | null;
  work_date: string;
  total_hours: number;
  approved_hours: number | null;
  approval_status: ApprovalStatus;
};

export type NiyojanIdRow = {
  hotel_code: string;
  employee_code: string | null;
  device_code: string | null;
};

export type NiyojanTicketRow = {
  id: string;
  ticket_no: number;
  subject: string;
  /** For a forwarded ticket this is the Super Admin's safe note, never the hotel's words. */
  description: string;
  category: string;
  status: TicketStatus;
  priority: TicketPriority;
  is_forwarded: boolean;
  hotel_code: string | null;
  employee_code: string | null;
  device_code: string | null;
  created_at: string;
};

export type SuperAdminDashboard = {
  period_month: string;
  hotels: number;
  employees_pending: number;
  total_minutes: number;
  approved_minutes: number;
  amount: number;
  open_tickets: number;
  import_errors: number;
};

export type HotelDashboard = {
  period_month: string;
  employees: number;
  total_minutes: number;
  approved_minutes: number;
  approval_rate: number;
  amount: number;
  currency: string;
  is_final: boolean;
  open_tickets: number;
};

export type NiyojanDashboard = {
  period_month: string;
  hotels: number;
  employees: number;
  total_hours: number;
  approved_hours: number;
  open_tickets: number;
  by_hotel: Array<{
    hotel_code: string;
    total_hours: number;
    approved_hours: number;
  }>;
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

export const rpc = {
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

  forwardTicket: (db: DB, args: { ticketId: string; note: string }) =>
    call<null>(db.rpc("forward_ticket", { p_ticket_id: args.ticketId, p_note: args.note })),

  niyojanRecordings: (
    db: DB,
    args: {
      from: string;
      to: string;
      hotelCode?: string | null;
      employeeCode?: string | null;
      deviceCode?: string | null;
    },
  ) =>
    call<NiyojanRecordingRow[]>(
      db.rpc("niyojan_recordings", {
        p_from: args.from,
        p_to: args.to,
        p_hotel_code: args.hotelCode ?? null,
        p_employee_code: args.employeeCode ?? null,
        p_device_code: args.deviceCode ?? null,
      }),
    ),

  niyojanIds: (db: DB) => call<NiyojanIdRow[]>(db.rpc("niyojan_ids")),

  niyojanTickets: (db: DB) => call<NiyojanTicketRow[]>(db.rpc("niyojan_tickets")),

  niyojanRaiseTicket: (
    db: DB,
    args: {
      subject: string;
      description: string;
      category?: string;
      hotelCode?: string | null;
      employeeCode?: string | null;
      deviceCode?: string | null;
    },
  ) =>
    call<string>(
      db.rpc("niyojan_raise_ticket", {
        p_subject: args.subject,
        p_description: args.description,
        p_category: args.category ?? "other",
        p_hotel_code: args.hotelCode ?? null,
        p_employee_code: args.employeeCode ?? null,
        p_device_code: args.deviceCode ?? null,
      }),
    ),

  dashboardSuperAdmin: (db: DB, month: string) =>
    call<SuperAdminDashboard>(db.rpc("dashboard_super_admin", { p_month: month })),

  dashboardHotel: (db: DB, month: string) =>
    call<HotelDashboard>(db.rpc("dashboard_hotel", { p_month: month })),

  dashboardNiyojan: (db: DB, month: string) =>
    call<NiyojanDashboard>(db.rpc("dashboard_niyojan", { p_month: month })),
};
