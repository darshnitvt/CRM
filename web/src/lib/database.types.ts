/**
 * Types for the 20 tables and 13 enum types in section 7 of the
 * Final Documentation.
 *
 * Replace this file with `supabase gen types typescript` output once the
 * schema is applied to a project; the names here follow the documentation
 * exactly so the generated file should be a drop-in replacement.
 */

// ---------- 7.9 Fixed value lists ----------
export type UserRoleEnum = "super_admin" | "hotel_admin" | "niyojan";
export type HotelStatus = "active" | "suspended" | "closed";
export type EmployeeStatus = "pending" | "active" | "inactive";
export type DeviceStatus = "available" | "assigned" | "faulty" | "retired";
export type RecordingSource = "api" | "upload" | "manual";
export type ImportSource = "api" | "file" | "folder";
export type ImportStatus = "running" | "done" | "partial" | "failed" | "skipped";
export type MonthStatus = "open" | "locked";
export type CommissionMethod = "fixed_monthly" | "percent_of_amount" | "per_hour";
export type TicketSource = "hotel" | "niyojan" | "super_admin";
export type TicketStatus = "open" | "in_progress" | "waiting" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "urgent";
export type MessageVisibility = "internal" | "hotel" | "niyojan";

export type TicketCategory =
  | "hours"
  | "ids"
  | "amounts"
  | "device"
  | "login"
  | "other";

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
  last_employee_no: number;
  last_device_no: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  role: UserRoleEnum;
  hotel_id: string | null;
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

export type Referral = {
  id: string;
  hotel_id: string;
  referred_by: string | null;
  paid_by: string | null;
  method: CommissionMethod;
  value: number;
  starts_on: string;
  ends_on: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ReferralCommission = {
  id: string;
  referral_id: string;
  hotel_id: string;
  statement_id: string;
  approved_minutes: number;
  base_amount: number;
  amount: number;
  created_at: string;
};

// ---------- Module E ----------
export type Ticket = {
  id: string;
  ticket_no: number;
  source: TicketSource;
  raised_by: string | null;
  hotel_id: string | null;
  employee_id: string | null;
  device_id: string | null;
  category: string;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  assigned_to: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TicketForward = {
  id: string;
  ticket_id: string;
  note: string;
  forwarded_by: string | null;
  forwarded_at: string;
};

export type TicketMessage = {
  id: string;
  ticket_id: string;
  author_id: string | null;
  author_role: UserRoleEnum;
  visibility: MessageVisibility;
  body: string;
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
