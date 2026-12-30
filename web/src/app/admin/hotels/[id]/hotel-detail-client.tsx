"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SetRateDialog } from "./set-rate-dialog";
import { FeatureToggles } from "./feature-toggles";
import { money, shortDate } from "@/lib/format";
import type { Hotel, HotelOwner, HourlyRate, HotelStatus } from "@/lib/database.types";

type Bundle = {
  hotel: Hotel;
  owners: HotelOwner[];
  rates: HourlyRate[];
  employees: number;
  devices: number;
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2.5 last:border-b-0">
      <dt className="text-sm text-[var(--muted-foreground)]">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

export function HotelDetailClient({ hotelId }: { hotelId: string }) {
  const { data, error, loading, reload } = useAsync<Bundle>(async () => {
    const db = createClient();

    const [hotelRes, ownersRes, ratesRes, empRes, devRes] = await Promise.all([
      db.from("hotels").select("*").eq("id", hotelId).single(),
      db.from("hotel_owners").select("*").eq("hotel_id", hotelId).order("is_primary", { ascending: false }),
      db
        .from("hourly_rates")
        .select("*")
        .eq("hotel_id", hotelId)
        .is("employee_id", null)
        .order("effective_from", { ascending: false }),
      db.from("employees").select("id", { count: "exact", head: true }).eq("hotel_id", hotelId),
      db.from("devices").select("id", { count: "exact", head: true }).eq("hotel_id", hotelId),
    ]);

    if (hotelRes.error) throw new Error(hotelRes.error.message);

    return {
      hotel: hotelRes.data as Hotel,
      owners: (ownersRes.data ?? []) as HotelOwner[],
      rates: (ratesRes.data ?? []) as HourlyRate[],
      employees: empRes.count ?? 0,
      devices: devRes.count ?? 0,
    };
  }, [hotelId]);

  async function changeStatus(status: HotelStatus) {
    const db = createClient();
    await db.from("hotels").update({ status }).eq("id", hotelId);
    reload();
  }

  if (loading) return <LoadingState label="Loading hotel" />;
  if (error) return <ErrorState error={error} />;
  if (!data) return null;

  const { hotel, owners, rates, employees, devices } = data;
  const currentRate = rates.find((r) => !r.effective_to);

  return (
    <>
      <Link
        href="/admin/hotels"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All hotels
      </Link>

      <PageHeader
        title={hotel.name}
        description={`Hotel ID ${hotel.hotel_code} · joined ${shortDate(hotel.onboarded_on)}`}
        actions={
          <Select
            aria-label="Hotel status"
            value={hotel.status}
            onChange={(e) => changeStatus(e.target.value as HotelStatus)}
            className="w-40"
          >
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="closed">Closed</option>
          </Select>
        }
      />

      {hotel.status !== "active" ? (
        <div className="mb-5 rounded-lg border border-[var(--destructive)]/35 bg-[var(--destructive)]/8 px-4 py-3 text-sm text-[var(--destructive)]">
          This hotel is {hotel.status}. All of its logins are blocked.
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hotel</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              <Row label="Hotel ID">
                <span className="tabular font-mono text-xs">{hotel.hotel_code}</span>
              </Row>
              <Row label="Status">
                <StatusBadge value={hotel.status} />
              </Row>
              <Row label="Phone">{hotel.phone || "—"}</Row>
              <Row label="Email">{hotel.email || "—"}</Row>
              <Row label="Address">
                {[hotel.address_line, hotel.city, hotel.state, hotel.postal_code, hotel.country]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </Row>
              <Row label="Currency">{hotel.currency}</Row>
              <Row label="Login email">
                {hotel.login_email || (
                  <span className="text-[var(--muted-foreground)]">Not created</span>
                )}
              </Row>
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Owner</CardTitle>
            </CardHeader>
            <CardContent>
              {owners.length === 0 ? (
                <p className="text-sm text-[var(--muted-foreground)]">No owner recorded.</p>
              ) : (
                <dl>
                  {owners.map((o) => (
                    <Row key={o.id} label={o.is_primary ? "Primary owner" : "Owner"}>
                      <span className="text-right">
                        {o.full_name}
                        {o.phone ? (
                          <span className="block text-xs text-[var(--muted-foreground)]">
                            {o.phone}
                          </span>
                        ) : null}
                        {o.email ? (
                          <span className="block text-xs text-[var(--muted-foreground)]">
                            {o.email}
                          </span>
                        ) : null}
                      </span>
                    </Row>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">At a glance</CardTitle>
            </CardHeader>
            <CardContent>
              <dl>
                <Row label="Employees">
                  <Link
                    href={`/admin/employees?hotel=${hotel.id}`}
                    className="text-[var(--primary)] hover:underline"
                  >
                    {employees}
                  </Link>
                </Row>
                <Row label="Devices">
                  <Link
                    href={`/admin/devices?hotel=${hotel.id}`}
                    className="text-[var(--primary)] hover:underline"
                  >
                    {devices}
                  </Link>
                </Row>
                <Row label="Amounts">
                  <Link
                    href={`/admin/amounts?hotel=${hotel.id}`}
                    className="text-[var(--primary)] hover:underline"
                  >
                    Open
                  </Link>
                </Row>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>

      <FeatureToggles hotel={hotel} onDone={reload} />

      <Card className="mt-5">
        <CardHeader className="flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base">Hourly rate</CardTitle>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              What the CRM pays this hotel for one approved hour. Current rate:{" "}
              <strong>
                {currentRate ? money(currentRate.hourly_rate, hotel.currency) : "not set"}
              </strong>
            </p>
          </div>
          <SetRateDialog hotelId={hotel.id} label="Set new rate" onDone={reload} />
        </CardHeader>
        <CardContent>
          {rates.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)]">
              No rate set yet. Hours cannot be turned into an amount until there is one.
            </p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Rate</TH>
                  <TH>From</TH>
                  <TH>To</TH>
                  <TH>State</TH>
                </TR>
              </THead>
              <TBody>
                {rates.map((r) => (
                  <TR key={r.id}>
                    <TD className="tabular font-medium">
                      {money(r.hourly_rate, hotel.currency)}
                    </TD>
                    <TD>{shortDate(r.effective_from)}</TD>
                    <TD>{r.effective_to ? shortDate(r.effective_to) : "—"}</TD>
                    <TD>
                      {r.effective_to ? (
                        <span className="text-xs text-[var(--muted-foreground)]">Past</span>
                      ) : (
                        <StatusBadge value="active" />
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
