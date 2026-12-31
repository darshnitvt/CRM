/**
 * The brand drawings: the logo mark, the sidebar skyline and the menu icons.
 *
 * Ported from tvt-crm-ui/react/brand.tsx. The paths are the design's own and
 * are not redrawn; only the colours are swapped for the tokens in globals.css
 * so one palette governs the whole app.
 *
 * All three are decoration: every one of them is hidden from screen readers,
 * and each menu item says its name in words beside its icon.
 */
import { cn } from "@/lib/utils";

export function LogoMark({ size = 38, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 38 38"
      fill="none"
      className={cn("flex-none", className)}
    ><rect width="38" height="38" rx="11" fill="var(--black)"></rect><path d="M6.500 8.5C17 8.5 17 14.6 31.500 14.6" stroke="var(--red)" strokeWidth="3.200" strokeLinecap="round"></path><path d="M6.500 15.5C17 15.5 17 17.6 31.500 17.6" stroke="var(--pink)" strokeWidth="3.200" strokeLinecap="round"></path><path d="M6.500 22.5C17 22.5 17 20.6 31.500 20.6" stroke="var(--line-4)" strokeWidth="3.200" strokeLinecap="round"></path><path d="M6.500 29.5C17 29.5 17 23.6 31.500 23.6" stroke="var(--estimate)" strokeWidth="3.200" strokeLinecap="round"></path></svg>
  );
}

/**
 * One unbroken red line that draws four small hotels, right across the 248px
 * sidebar, just above the user name. Desktop only: the design hides it once the
 * sidebar becomes the phone top bar. The line runs past both edges on purpose,
 * so it has no loose ends inside the panel - the sidebar clips it.
 */
export function SidebarSkyline() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 -2 248 86"
      className="mt-auto -ml-[14px] hidden h-[86px] w-[248px] flex-none min-[901px]:block"
    ><rect x="29.5" y="48.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="38.5" y="48.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="47.5" y="48.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="29.5" y="58.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="38.5" y="58.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="47.5" y="58.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="74.3" y="30.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="84.5" y="30.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="94.7" y="30.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="74.3" y="40.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="84.5" y="40.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="94.7" y="40.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="74.3" y="50.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="84.5" y="50.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="94.7" y="50.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="74.3" y="60.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="84.5" y="60.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="94.7" y="60.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="128.2" y="40.9" width="5.3" height="6.1" rx="1" fill="var(--text-quiet)" ></rect><rect x="141.4" y="40.9" width="5.3" height="6.1" rx="1" fill="var(--text-quiet)" ></rect><rect x="154.6" y="40.9" width="5.3" height="6.1" rx="1" fill="var(--red)" ></rect><rect x="128.2" y="51.5" width="5.3" height="6.1" rx="1" fill="var(--text-quiet)" ></rect><rect x="141.4" y="51.5" width="5.3" height="6.1" rx="1" fill="var(--text-quiet)" ></rect><rect x="154.6" y="51.5" width="5.3" height="6.1" rx="1" fill="var(--text-quiet)" ></rect><rect x="186.3" y="26.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="196.5" y="26.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="206.7" y="26.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="186.3" y="36.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="196.5" y="36.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="206.7" y="36.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="186.3" y="46.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="196.5" y="46.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="206.7" y="46.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="186.3" y="56.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><rect x="196.5" y="56.5" width="5" height="5.8" rx="1" fill="var(--red)" ></rect><rect x="206.7" y="56.5" width="5" height="5.8" rx="1" fill="var(--text-quiet)" ></rect><path fill="none" strokeWidth="2.5" d="M-4 81H26V41H35.6v-4.8h10.8v4.8H56V81H70V23L87.0 10.2L104 23V81H122V33Q144.0 13.8 166 33V81H182V19h11.2v-8.7h11.2v-8.7h11.6V81H252" stroke="var(--red)"></path></svg>
  );
}

/** The menu icon for each screen, by the name the menu shows. */
export const MENU_ICONS = {
  "Dashboard": "M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z",
  "Hotels": "M4 17V4.5A1.5 1.5 0 0 1 5.5 3h6A1.5 1.5 0 0 1 13 4.5V17M13 8h2a1.5 1.5 0 0 1 1.5 1.5V17M2.5 17h15M7 6.5h3M7 9.7h3M7 13h3",
  "Employees": "M8 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 16.5c.4-3 2.6-4.6 5.5-4.6s5.100 1.600 5.500 4.600M13.500 4a2.800 2.800 0 0 1 0 5.200M15 12.200c1.500.6 2.400 2 2.600 4.300",
  "Devices": "M3 6.500h2.500L7 4.500h6l1.500 2H17v9.500H3zM10 13.500a2.600 2.600 0 1 0 0-5.200 2.600 2.600 0 0 0 0 5.200z",
  "Hours": "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 6v4.200l2.800 1.800",
  "Amounts": "M3 6h14v9H3zM10 12.700a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM5.500 8.500v0M14.500 12.500v0",
  "Financial analysis": "M10 3.500a6.500 6.500 0 1 0 6.500 6.500H10zM12.500 2.800a5.500 5.500 0 0 1 4.700 4.700h-4.700z",
  "Performance": "M3.500 16.500h13M5.500 13.500v-3M10 13.500v-8M14.500 13.500V8",
  "Reports": "M5 3h6.500L15 6.500V17H5zM11.500 3v3.500H15",
  "History": "M4 6.500A7 7 0 1 1 3 10M3.500 3.500v3.300h3.300M10 6.500V10l2.500 1.500",
  "Minute app": "M6 2.500h8V17.500H6zM9 15h2",
} as const;

export type MenuIconName = keyof typeof MENU_ICONS;

export function isMenuIconName(name: string): name is MenuIconName {
  return name in MENU_ICONS;
}

export function MenuIcon({ name, size = 20 }: { name: MenuIconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
    >
      <path d={MENU_ICONS[name]} />
    </svg>
  );
}
