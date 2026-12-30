import {
  Building2,
  CalendarClock,
  Clock,
  Coins,
  Fingerprint,
  Gauge,
  History,
  LifeBuoy,
  PlugZap,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "./roles";
import type { Feature } from "./features";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Stage of the build plan (section 12) that delivers this screen. */
  stage: number;
  /** What the screen will do, from sections 2.2 to 2.4. */
  summary: string;
  /**
   * For a hotel screen: the switch that decides whether this hotel sees it.
   * Without one, the screen is always shown.
   */
  feature?: Feature;
};

export const NAV: Record<UserRole, NavItem[]> = {
  super_admin: [
    { href: "/admin", label: "Dashboard", icon: Gauge, stage: 1,
      summary: "Hotels, employees to approve, hours, amounts, open tickets and upload errors." },
    { href: "/admin/hotels", label: "Hotels", icon: Building2, stage: 2,
      summary: "Add and manage hotels: owner details, address, joining date, currency and hourly rate." },
    { href: "/admin/employees", label: "Employees", icon: Users, stage: 2,
      summary: "Approve employees added by hotels. Set an employee's own hourly rate if needed." },
    { href: "/admin/devices", label: "Devices", icon: Smartphone, stage: 2,
      summary: "Add devices for a hotel and assign them to employees." },
    { href: "/admin/hours", label: "Hours", icon: Clock, stage: 3,
      summary: "Receive hours by API, upload or typing. Edit until the month is locked. See the error list." },
    { href: "/admin/amounts", label: "Amounts", icon: Coins, stage: 3,
      summary: "Daily and monthly amounts for every hotel. Lock a month to make it final, or unlock to correct it." },
    { href: "/admin/performance", label: "Performance", icon: CalendarClock, stage: 5,
      summary: "Compare hotels by total hours, approved hours, approval rate and monthly amount." },
    { href: "/admin/tickets", label: "Tickets", icon: LifeBuoy, stage: 4,
      summary: "Handle all tickets, set priority, and forward a ticket to Niyojan with a safe note." },
    { href: "/admin/history", label: "History", icon: History, stage: 5,
      summary: "Every change with date, time and user." },
    { href: "/admin/connection", label: "Minute app", icon: PlugZap, stage: 6,
      summary: "How hours reach the CRM, and what is still to confirm with the Minute app." },
  ],
  hotel_admin: [
    { href: "/hotel", label: "Dashboard", icon: Gauge, stage: 1,
      summary: "Employees, total and approved hours, daily and monthly amounts, performance and open tickets." },
    { href: "/hotel/employees", label: "Employees", icon: Users, stage: 2,
      summary: "Add and edit your employees. New employees wait for Super Admin approval." },
    { href: "/hotel/hours", label: "Hours", icon: Clock, stage: 3,
      summary: "View your employees' total and approved hours.", feature: "hours" },
    { href: "/hotel/amounts", label: "Amounts", icon: Coins, stage: 3,
      summary: "Daily amounts, the running monthly estimate and the final monthly amount.", feature: "amounts" },
    { href: "/hotel/performance", label: "Performance", icon: CalendarClock, stage: 5,
      summary: "Your total hours, approved hours, approval rate and 6-month trend.", feature: "performance" },
    { href: "/hotel/tickets", label: "Tickets", icon: LifeBuoy, stage: 4,
      summary: "Raise a query, follow its status and reply to the Super Admin.", feature: "tickets" },
    { href: "/hotel/history", label: "History", icon: History, stage: 5,
      summary: "Your past months and your own changes.", feature: "history" },
  ],
  niyojan: [
    { href: "/niyojan", label: "Dashboard", icon: Gauge, stage: 1,
      summary: "Total and approved hours by Hotel ID, and open tickets." },
    { href: "/niyojan/hours", label: "Hours", icon: Clock, stage: 4,
      summary: "Total and approved hours by Hotel ID, Employee ID or Device ID. No names and no amounts." },
    { href: "/niyojan/ids", label: "IDs", icon: Fingerprint, stage: 4,
      summary: "The list of active Hotel, Employee and Device IDs." },
    { href: "/niyojan/tickets", label: "Tickets", icon: LifeBuoy, stage: 4,
      summary: "Raise tickets using CRM IDs, and reply to tickets forwarded by the Super Admin." },
  ],
};

export function navItem(role: UserRole, href: string): NavItem | undefined {
  return NAV[role].find((item) => item.href === href);
}
