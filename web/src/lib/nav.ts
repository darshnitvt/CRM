import {
  Building2,
  CalendarClock,
  Clock,
  Coins,
  Fingerprint,
  Gauge,
  FileBarChart,
  PieChart,
  History,
  PlugZap,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "./roles";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Stage of the build plan (section 12) that delivers this screen. */
  stage: number;
  /** What the screen will do, from sections 2.2 to 2.4. */
  summary: string;
  /**
   * The small heading this item sits under in the menu. The first item has
   * none: the design puts Dashboard on its own, above the first group.
   */
  group?: string;
};

/** The menu headings, in the order the design shows them. */
export const NAV_GROUPS = {
  people: "People and devices",
  money: "Hours and money",
  results: "Results",
} as const;

export const NAV: Record<UserRole, NavItem[]> = {
  super_admin: [
    { href: "/admin", label: "Dashboard", icon: Gauge, stage: 1,
      summary: "Hotels, employees to approve, hours, amounts and upload errors." },
    { href: "/admin/hotels", label: "Hotels", icon: Building2, stage: 2,
      summary: "Add and manage hotels: owner details, address, joining date, currency and hourly rate.", group: NAV_GROUPS.people },
    { href: "/admin/employees", label: "Employees", icon: Users, stage: 2,
      summary: "Approve employees added by hotels. Set an employee's own hourly rate if needed.", group: NAV_GROUPS.people },
    { href: "/admin/devices", label: "Devices", icon: Smartphone, stage: 2,
      summary: "Add devices for a hotel and assign them to employees.", group: NAV_GROUPS.people },
    { href: "/admin/hours", label: "Hours", icon: Clock, stage: 3,
      summary: "Receive hours by API, upload or typing. Edit until the month is locked. See the error list.", group: NAV_GROUPS.money },
    { href: "/admin/amounts", label: "Amounts", icon: Coins, stage: 3,
      summary: "Every hotel listed for any period, searchable. Edit approved hours and the amount follows. Lock a month to make it final.", group: NAV_GROUPS.money },
    { href: "/admin/finance", label: "Financial analysis", icon: PieChart, stage: 5,
      summary: "Analytics for the whole system: money and hours, as charts, a pie, and tables. Any period, exported as CSV or PDF.", group: NAV_GROUPS.money },
    { href: "/admin/performance", label: "Performance", icon: CalendarClock, stage: 5,
      summary: "Compare hotels by total hours, approved hours, approval rate and monthly amount.", group: NAV_GROUPS.results },
    { href: "/admin/reports", label: "Reports", icon: FileBarChart, stage: 5,
      summary: "Hours by hotel, and the ID-only report for Niyojan. CSV or PDF, by day, week, month, year or custom dates.", group: NAV_GROUPS.results },
    { href: "/admin/history", label: "History", icon: History, stage: 5,
      summary: "Every change with date, time and user.", group: NAV_GROUPS.results },
    { href: "/admin/connection", label: "Minute app", icon: PlugZap, stage: 6,
      summary: "How hours reach the CRM, and what is still to confirm with the Minute app.", group: NAV_GROUPS.results },
    { href: "/admin/security", label: "Security", icon: Fingerprint, stage: 6,
      summary: "Two-step verification for this login: add or remove an authenticator app.", group: NAV_GROUPS.results },
  ]

};

export function navItem(role: UserRole, href: string): NavItem | undefined {
  return NAV[role].find((item) => item.href === href);
}
