"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Clock,
  Coins,
  LifeBuoy,
  Share2,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type SuperAdminDashboard } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { approvalRate, hours, money, monthStart, percent } from "@/lib/format";
import type { LucideIcon } from "lucide-react";

export function AdminDashboardClient() {
  const [month, setMonth] = useState(monthStart());

  const { data, error, loading } = useAsync<SuperAdminDashboard>(
    async () => await rpc.dashboardSuperAdmin(createClient(), month),
    [month],
  );

  if (loading) return <LoadingState label="Loading your dashboard" />;
  if (error) return <ErrorState error={error} />;

  const d = data;

  return (
    <div className="space-y-5">
      <MonthNav month={month} onChange={setMonth} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Hotels" value={d?.hotels} icon={Building2} href="/admin/hotels" />
        <Tile
          label="Employees to approve"
          value={d?.employees_pending}
          icon={UserCheck}
          href="/admin/employees"
          alert={(d?.employees_pending ?? 0) > 0}
        />
        <Tile label="Hours recorded" value={hours(d?.total_minutes)} icon={Clock} href="/admin/hours" />
        <Tile
          label="Hours approved"
          value={hours(d?.approved_minutes)}
          icon={Clock}
          hint={percent(approvalRate(d?.approved_minutes ?? 0, d?.total_minutes ?? 0))}
          href="/admin/hours"
        />
        <Tile
          label="Owed to hotels"
          value={money(d?.amount)}
          icon={Coins}
          href="/admin/amounts"
        />
        <Tile
          label="Commission earned"
          value={money(d?.commission)}
          icon={Share2}
          href="/admin/referrals"
        />
        <Tile
          label="Open tickets"
          value={d?.open_tickets}
          icon={LifeBuoy}
          href="/admin/tickets"
          alert={(d?.open_tickets ?? 0) > 0}
        />
        <Tile
          label="Rows not saved"
          value={d?.import_errors}
          icon={AlertTriangle}
          href="/admin/hours"
          alert={(d?.import_errors ?? 0) > 0}
        />
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  icon: Icon,
  href,
  alert,
}: {
  label: string;
  value?: string | number | null;
  hint?: string;
  icon: LucideIcon;
  href: string;
  alert?: boolean;
}) {
  return (
    <Link href={href} className="block">
      <Card
        className={`transition-colors hover:border-[var(--primary)]/40 ${
          alert ? "border-[var(--warning)]/50" : ""
        }`}
      >
        <CardContent className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--muted-foreground)]">{label}</span>
            <Icon
              className={`size-4 shrink-0 ${
                alert ? "text-[var(--warning-foreground)]" : "text-[var(--muted-foreground)]"
              }`}
              aria-hidden
            />
          </div>
          <div className="tabular mt-2 text-2xl font-semibold">
            {value ?? <span className="text-[var(--muted-foreground)]">&mdash;</span>}
          </div>
          {hint ? <div className="mt-1 text-xs text-[var(--muted-foreground)]">{hint}</div> : null}
        </CardContent>
      </Card>
    </Link>
  );
}
