/**
 * Types for the 17 tables and 8 enum types in section 7 of the
 * Final Documentation.
 *
 * Replace this file with `supabase gen types typescript` output once the
 * schema is applied to a project; the names here follow the documentation
 * exactly so the generated file should be a drop-in replacement.
 */

// ---------- 7.9 Fixed value lists ----------
/** One interface, one role. Hotels and Niyojan receive report files instead. */
export type UserRoleEnum = "super_admin";
export type HotelStatus = "active" | "suspended" | "closed";
export type EmployeeStatus = "pending" | "active" | "inactive";
export type DeviceStatus = "available" | "assigned" | "faulty" | "retired";
export type RecordingSource = "api" | "upload" | "manual";
export type ImportSource = "api" | "file" | "folder";
export type ImportStatus = "running" | "done" | "partial" | "failed" | "skipped";
export type MonthStatus = "open" | "locked";
export type ApprovalStatus = "pending" | "approved" | "partial" | "rejected";

// ---------- Module A ----------
export type AppSettings = {
  id: boolean;
  login_domain: string | null;
  updated_at: string;
};

export type Hotel = {
  id: string;
  hotel_no: number;
  /** The hotel's four letters, e.g. SERY. Employee and device IDs are built on it. */
  hotel_slug: string;
  /** e.g. TVT-SERY-2501 - letters, year registered, sequence within that year. */
  hotel_code: string;
  name: string;
  phone: string | null;
  email: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  onboarded_on: string;
  currency: string;
  login_email: string | null;
  status: HotelStatus;
  /** How many people work here, and how many of them are on the Minute app. */
  employee_count: number | null;
  minute_app_users: number | null;
  /** What TVT charges on this hotel's amount, as a percentage. 0 until set. */
  tvt_fee_pct: number;
  last_employee_no: number;
  last_device_no: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ReferralPartner = {
  id: string;
  partner_no: number;
  partner_code: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type HotelPartner = {
  id: string;
  hotel_id: string;
  partner_id: string;
  commission_pct: number;
  started_on: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  role: UserRoleEnum;
  full_name: string;
  is_demo: boolean;
  access_expires_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type HotelOwner = {
  id: string;
  hotel_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
};

// ---------- Module B ----------
export type Employee = {
  id: string;
  hotel_id: string;
  employee_no: number;
  employee_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  job_title: string | null;
  joined_on: string | null;
  left_on: string | null;
  login_email: string | null;
  status: EmployeeStatus;
  created_at: string;
  updated_at: string;
};

export type Device = {
  id: string;
  hotel_id: string;
  device_no: number;
  device_code: string;
  model: string | null;
  serial_number: string | null;
  status: DeviceStatus;
  created_at: string;
  updated_at: string;
};

export type DeviceAssignment = {
  id: string;
  hotel_id: string;
  device_id: string;
  employee_id: string;
  starts_on: string;
  ends_on: string | null;
  created_at: string;
  updated_at: string;
};

export type HourlyRate = {
  id: string;
  hotel_id: string;
  employee_id: string | null;
  hourly_rate: number;
  effective_from: string;
  effective_to: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// ---------- Module C ----------
export type ImportBatch = {
  id: string;
  source: ImportSource;
  name: string | null;
  status: ImportStatus;
  rows_received: number;
  rows_saved: number;
  rows_failed: number;
  started_by: string | null;
  started_at: string;
  finished_at: string | null;
};

export type ImportFile = {
  id: string;
  batch_id: string;
  file_path: string;
  storage_path: string | null;
  size_bytes: number | null;
  checksum: string | null;
  status: ImportStatus;
  rows_received: number;
  rows_saved: number;
  rows_failed: number;
  created_at: string;
};

export type ImportError = {
  id: string;
  batch_id: string;
  file_id: string | null;
  payload: Record<string, unknown>;
  reason: string;
  is_resolved: boolean;
  resolved_by: string | null;
  created_at: string;
};

export type Recording = {
  id: string;
  hotel_id: string;
  employee_id: string;
  device_id: string | null;
  external_recording_id: string | null;
  work_date: string;
  total_minutes: number;
  approved_minutes: number | null;
  total_hours: number;
  approved_hours: number | null;
  approval_status: ApprovalStatus;
  source: RecordingSource;
  import_batch_id: string | null;
  import_file_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// ---------- Module D ----------
export type MonthlyStatement = {
  id: string;
  hotel_id: string;
  period_month: string;
  status: MonthStatus;
  total_minutes: number | null;
  approved_minutes: number | null;
  total_amount: number | null;
  currency: string | null;
  locked_at: string | null;
  locked_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DailyAmount = {
  id: string;
  hotel_id: string;
  statement_id: string;
  employee_id: string;
  work_date: string;
  total_minutes: number;
  approved_minutes: number;
  hourly_rate: number | null;
  amount: number;
  created_at: string;
};

// ---------- Module F ----------
export type AuditLog = {
  id: number;
  table_name: string;
  record_id: string;
  hotel_id: string | null;
  action: "INSERT" | "UPDATE" | "DELETE";
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  changed_by: string | null;
  changed_at: string;
};
