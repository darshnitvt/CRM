import { format } from "date-fns";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { daysRemaining } from "@/lib/access";
import { ROLE_LABEL } from "@/lib/roles";
import type { Session } from "@/lib/auth";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2.5 last:border-b-0">
      <dt className="text-sm text-[var(--muted-foreground)]">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

/**
 * Shows exactly which login is open and what it may do. This is how stage 1 is
 * checked: "Each demo login opens only its own dashboard."
 */
export function SessionCard({ session }: { session: Session }) {
  const { profile, hotel } = session;
  const left = daysRemaining(profile.access_expires_at);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">Signed in</CardTitle>
        <CardDescription>
          Role-based routing is active. This login can open only its own dashboard.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl>
          <Row label="Name">{profile.full_name}</Row>
          <Row label="Role">{ROLE_LABEL[profile.role]}</Row>
          {hotel ? (
            <>
              <Row label="Hotel">{hotel.name}</Row>
              <Row label="Hotel ID">
                <span className="tabular font-mono text-xs">{hotel.hotel_code}</span>
              </Row>
            </>
          ) : null}
          <Row label="Login type">
            {profile.is_demo ? (
              <Badge variant="warning">Demo</Badge>
            ) : (
              <Badge variant="success">Full</Badge>
            )}
          </Row>
          <Row label="Access ends">
            {profile.access_expires_at ? (
              <>
                {format(new Date(profile.access_expires_at), "d MMM yyyy")}
                {left !== null ? (
                  <span className="ml-2 text-[var(--muted-foreground)]">
                    ({left} day{left === 1 ? "" : "s"} left)
                  </span>
                ) : null}
              </>
            ) : (
              "Never"
            )}
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}
