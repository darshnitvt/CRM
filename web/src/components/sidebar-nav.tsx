"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV } from "@/lib/nav";
import { ROLE_HOME, type UserRole } from "@/lib/roles";
import { LogoMark, MenuIcon, SidebarSkyline, isMenuIconName } from "@/components/brand";
import { InitialsTile } from "@/components/charts/hour-lines";
import { SignOutButton } from "@/components/sign-out-button";
import { DemoExpiryNote } from "@/components/demo-expiry";

/**
 * The whole left-hand side of the app: logo, menu, skyline, user and Log out.
 *
 * Below 901px it is not a sidebar at all but the top bar, and the menu hides
 * behind a Menu button, which is why the lot lives in one client component:
 * open or closed is one piece of state for the bar, the menu and the user row.
 *
 * It takes the role, never the items. NAV carries lucide icon components, and a
 * React component is not serializable: handing one from a Server Component to a
 * Client Component as a prop is what "Only plain objects can be passed"
 * complains about. Importing NAV here keeps the icons on the client side.
 */
export function SidebarNav({
  role,
  scope,
  userName,
  isDemo,
  expiresAt,
}: {
  role: UserRole;
  /** The line under the name of the app: the hotel, or what the CRM is for. */
  scope: string;
  userName: string;
  isDemo: boolean;
  expiresAt: string | null;
}) {
  const pathname = usePathname();
  const items = NAV[role];
  const [open, setOpen] = React.useState(false);
  const menuButton = React.useRef<HTMLButtonElement>(null);

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || !open) return;
    setOpen(false);
    menuButton.current?.focus();
  }

  return (
    <aside
      onKeyDown={onKeyDown}
      className={cn(
        "on-dark relative flex flex-col gap-0 overflow-hidden bg-[var(--sidebar)] px-4 py-3",
        "text-[var(--surface)]",
        "min-[901px]:gap-5 min-[901px]:px-3.5 min-[901px]:py-[22px]",
      )}
    >
      <div className="relative flex items-center gap-3">
        <Link
          href={ROLE_HOME[role]}
          className="flex min-w-0 flex-1 items-center gap-3 text-[var(--surface)] hover:text-[var(--surface)]"
        >
          <LogoMark />
          <span className="min-w-0 flex-1">
            <span className="display block text-[19px] leading-[1.2]">TVT-CRM</span>
            <span className="block truncate text-[13px] text-[var(--on-black-muted)]" title={scope}>
              {scope}
            </span>
          </span>
        </Link>

        <button
          type="button"
          ref={menuButton}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="main-menu"
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--sidebar-label)]",
            "px-3.5 font-semibold text-[var(--surface)] min-[901px]:hidden",
          )}
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 5.500h14M3 10h14M3 14.500h14" />
          </svg>
          Menu
        </button>
      </div>

      <nav
        id="main-menu"
        aria-label="Main"
        className={cn(
          "relative gap-0.5 pt-3",
          "min-[901px]:flex min-[901px]:flex-col min-[901px]:pt-0",
          open ? "grid grid-cols-2" : "hidden min-[901px]:flex",
        )}
      >
        {items.map((item, i) => {
          const active =
            pathname === item.href ||
            (item.href !== ROLE_HOME[role] && pathname.startsWith(item.href + "/"));
          const Icon = item.icon;
          // The heading is drawn once, by the first item that sits under it.
          const newGroup = item.group && item.group !== items[i - 1]?.group ? item.group : null;

          return (
            <React.Fragment key={item.href}>
              {newGroup ? (
                <b className="col-span-full px-3 pb-1 pt-3 text-[13px] font-medium text-[var(--sidebar-label)]">
                  {newGroup}
                </b>
              ) : null}
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[42px] min-w-0 items-center gap-3 rounded-xl px-3",
                  "text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--surface)]",
                  // Open on a phone the items are tiles, so each one carries a
                  // background of its own; the current one stays red.
                  active
                    ? "bg-[var(--red)] font-semibold text-[var(--surface)] hover:bg-[var(--red)]"
                    : "max-[901px]:bg-[var(--sidebar-hover)]",
                )}
              >
                {isMenuIconName(item.label) ? (
                  <MenuIcon name={item.label} />
                ) : (
                  <Icon className="size-5 shrink-0" aria-hidden />
                )}
                <span className="truncate">{item.label}</span>
              </Link>
            </React.Fragment>
          );
        })}
      </nav>

      <SidebarSkyline />

      <div
        className={cn(
          "relative items-center gap-2.5 px-1 pt-3",
          open ? "flex" : "hidden min-[901px]:flex",
        )}
      >
        <InitialsTile text={initialsOf(userName)} className="bg-[var(--hour-lines-ground)]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold" title={userName}>
            {userName}
          </span>
          {isDemo ? <DemoExpiryNote expiresAt={expiresAt} /> : null}
        </span>
        <SignOutButton />
      </div>
    </aside>
  );
}

/** Two letters for the tile beside the name. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}
