"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock, Coins, Gauge, LifeBuoy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type HotelDashboard } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { hours, money, monthStart, percent } from "@/lib/format";

export function HotelDashboardClient() {
  const [month, setMonth] = useState(monthStart());

  const { data, error, loading } = useAsync<HotelDashboard>(
    async () => await rpc.dashboardHotel(createClient(), month),
    [month],
  );

  if (loading) return <LoadingState label="Loading your dashboard" />;
  if (error) return <ErrorState error={error} />;

  const d = data;
  const currency = d?.currency ?? "USD";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <MonthNav month={month} onChange={setMonth} />
        <Badge variant={d?.is_final ? "success" : "warning"}>
          {d?.is_final ? "Month locked — amount is final" : "Month open — amount is an estimate"}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Tile label="Employees" value={d?.employees} icon={Users} href="/hotel/employees" />
        <Tile label="Hours recorded" value={hours(d?.total_minutes)} icon={Clock} href="/hotel/hours" />
        <Tile label="Hours approved" value={hours(d?.approved_minutes)} icon={Clock} href="/hotel/hours" />
        <Tile
          label="Approval rate"
          value={percent(d?.approval_rate ?? 0)}
          icon={Gauge}
          href="/hotel/performance"
        />
        <Tile
          label={d?.is_final ? "Final amount" : "Estimated amount"}
          value={money(d?.amount, currency)}
          icon={Coins}
          href="/hotel/amounts"
        />
        <Tile
          label="Open tickets"
          value={d?.open_tickets}
          icon={LifeBuoy}
          href="/hotel/tickets"
          alert={(d?.open_tickets ?? 0) > 0}
        />
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  icon: Icon,
  href,
  alert,
}: {
  label: string;
  value?: string | number | null;
  icon: LucideIcon;
  href: string;
  alert?: boolean;
}) {
  return (
    <Link href={href} className="block">
      <Card
        className={`transition-colors hover:border-[var(--role-hotel)]/40 ${
          alert ? "border-[var(--warning)]/50" : ""
        }`}
      >
        <CardContent className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--muted-foreground)]">{label}</span>
            <Icon className="size-4 shrink-0 text-[var(--muted-foreground)]" aria-hidden />
          </div>
          <div className="tabular mt-2 text-2xl font-semibold">
            {value ?? <span className="text-[var(--muted-foreground)]">&mdash;</span>}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
