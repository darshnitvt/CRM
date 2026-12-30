import Link from "next/link";
import { SidebarNav } from "@/components/sidebar-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { DemoExpiryBanner, DemoExpiryNote } from "@/components/demo-expiry";
import { ROLE_HOME, ROLE_LABEL, type UserRole } from "@/lib/roles";
import type { Session } from "@/lib/auth";

const ROLE_BG: Record<UserRole, string> = {
  super_admin: "bg-[var(--role-admin)]",
  hotel_admin: "bg-[var(--role-hotel)]",
  niyojan: "bg-[var(--role-niyojan)]",
};

export function AppShell({
  session,
  children,
}: {
  session: Session;
  children: React.ReactNode;
}) {
  const { profile, hotel } = session;
  const role = profile.role;

  // Who the dashboard belongs to: the hotel's own CRM ID, or the role name.
  const scope = hotel ? `${hotel.name} - ${hotel.hotel_code}` : ROLE_LABEL[role];

  return (
    <div className="flex min-h-screen">
      <aside
        className={`${ROLE_BG[role]} hidden w-64 shrink-0 flex-col py-5 text-white md:flex`}
      >
        <Link href={ROLE_HOME[role]} className="px-6 pb-5">
          <div className="text-[15px] font-semibold leading-tight tracking-wide">
            TVT-CRM
          </div>
        </Link>

        <div className="mx-3 mb-4 rounded-lg bg-white/10 px-3 py-2">
          <div className="text-[11px] uppercase tracking-wider text-white/60">
            {ROLE_LABEL[role]}
          </div>
          <div className="truncate text-sm font-medium" title={scope}>
            {scope}
          </div>
        </div>

        <SidebarNav role={role} features={hotel} />

        <div className="mt-auto px-3 pt-4">
          <div className="mb-2 border-t border-white/15 pt-3 px-3">
            <div className="truncate text-sm font-medium" title={profile.full_name}>
              {profile.full_name}
            </div>
            {profile.is_demo ? <DemoExpiryNote expiresAt={profile.access_expires_at} /> : null}
          </div>
          <SignOutButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header: the sidebar is hidden below md. */}
        <header
          className={`${ROLE_BG[role]} flex items-center justify-between px-4 py-3 text-white md:hidden`}
        >
          <Link href={ROLE_HOME[role]} className="text-sm font-semibold">
            TVT-CRM - {ROLE_LABEL[role]}
          </Link>
          <SignOutButton />
        </header>

        {profile.is_demo ? <DemoExpiryBanner expiresAt={profile.access_expires_at} /> : null}

        <main className="flex-1 px-6 py-7 lg:px-9">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
