import { SidebarNav } from "@/components/sidebar-nav";
import { DemoExpiryBanner } from "@/components/demo-expiry";
import { ROLE_LABEL } from "@/lib/roles";
import type { Session } from "@/lib/auth";

/**
 * The frame every screen behind the login sits in: a 248px sidebar beside the
 * page on a desktop, and the same bar across the top of a phone or tablet,
 * where the menu hides behind a Menu button.
 */
export function AppShell({
  session,
  children,
}: {
  session: Session;
  children: React.ReactNode;
}) {
  const { profile, hotel } = session;
  const role = profile.role;

  // Who this CRM is showing: the hotel's own CRM ID when there is one, and
  // otherwise what the screens are for, as the design's subtitle says it.
  const scope = hotel ? `${hotel.name} - ${hotel.hotel_code}` : "Hotels, hours and amounts";

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[var(--ground)] min-[901px]:grid-cols-[248px_minmax(0,1fr)]">
      <SidebarNav
        role={role}
        scope={scope}
        userName={profile.full_name || ROLE_LABEL[role]}
        isDemo={profile.is_demo}
        expiresAt={profile.access_expires_at}
      />

      <div className="flex min-w-0 flex-col">
        {profile.is_demo ? <DemoExpiryBanner expiresAt={profile.access_expires_at} /> : null}

        <main className="mx-auto flex w-full min-w-0 max-w-[1680px] flex-col gap-[22px] px-[clamp(16px,2.6vw,34px)] pb-9 pt-5">
          {children}
        </main>
      </div>
    </div>
  );
}
