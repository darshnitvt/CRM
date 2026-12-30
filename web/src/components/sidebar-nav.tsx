"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV } from "@/lib/nav";
import { isOn, type HotelFeatures } from "@/lib/features";
import type { UserRole } from "@/lib/roles";

// The role, not the items. NAV carries lucide icon components, and a React
// component is not serializable: handing one from a Server Component to a Client
// Component as a prop is what "Only plain objects can be passed" complains about.
// Importing NAV here keeps the icons on the client side of the boundary.
export function SidebarNav({
  role,
  features,
}: {
  role: UserRole;
  features: HotelFeatures | null;
}) {
  const pathname = usePathname();
  // A screen the Super Admin has switched off for this hotel is not listed.
  const items = NAV[role].filter((item) => !item.feature || isOn(features, item.feature));

  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Dashboard sections">
      {items.map((item) => {
        const active =
          pathname === item.href ||
          (item.href !== "/admin" &&
            item.href !== "/hotel" &&
            item.href !== "/niyojan" &&
            pathname.startsWith(item.href + "/"));
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-white/15 text-white"
                : "text-white/70 hover:bg-white/10 hover:text-white",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
