"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type PerformanceReport } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { ChartFrame } from "@/components/charts/chart-frame";
import { ChartTooltip } from "@/components/charts/tooltip";
import { AXIS, LINE, SERIES, axisProps } from "@/components/charts/theme";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { approvalRate, hours, money, monthLabel, percent } from "@/lib/format";

type EmployeeRow = PerformanceReport["employees"][number];

export function PerformanceView({
  hotelId,
  month,
  currency = "USD",
}: {
  hotelId: string;
  month: string;
  currency?: string;
}) {
  const { data, error, loading } = useAsync<PerformanceReport | null>(async () => {
    if (!hotelId) return null;
    return await rpc.performanceReport(createClient(), { hotelId, month });
  }, [hotelId, month]);

  const trend = useMemo(
    () =>
      (data?.trend ?? []).map((t) => ({
        month: monthLabel(t.period_month).slice(0, 3),
        full: monthLabel(t.period_month),
        total: Number((t.total_minutes / 60).toFixed(2)),
        approved: Number((t.approved_minutes / 60).toFixed(2)),
        amount: Number(t.amount ?? 0),
      })),
    [data],
  );

  const columns = useMemo<ColumnDef<EmployeeRow, unknown>[]>(
    () => [
      {
        accessorKey: "employee_code",
        header: "Employee",
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.employee_code}</span>
            <span className="block text-[var(--muted-foreground)]">{row.original.full_name}</span>
          </span>
        ),
      },
      {
        accessorKey: "total_minutes",
        header: "Total hours",
        cell: ({ getValue }) => <span className="tabular">{hours(getValue() as number)}</span>,
      },
      {
        accessorKey: "approved_minutes",
        header: "Approved hours",
        cell: ({ getValue }) => <span className="tabular">{hours(getValue() as number)}</span>,
      },
      {
        id: "rate",
        header: "Approval rate",
        accessorFn: (r) => approvalRate(r.approved_minutes, r.total_minutes),
        cell: ({ getValue }) => <span className="tabular">{percent(getValue() as number)}</span>,
      },
      {
        accessorKey: "days_recorded",
        header: "Days recorded",
        cell: ({ getValue }) => <span className="tabular">{String(getValue() ?? 0)}</span>,
      },
    ],
    [],
  );

  if (!hotelId) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-sm text-[var(--muted-foreground)]">
          Choose a hotel to see its performance.
        </CardContent>
      </Card>
    );
  }
  if (loading) return <LoadingState label="Working out performance" />;
  if (error) return <ErrorState error={error} />;
  if (!data) return null;

  const rate = approvalRate(data.approved_minutes, data.total_minutes);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Total hours" value={hours(data.total_minutes)} />
        <Figure label="Approved hours" value={hours(data.approved_minutes)} />
        <Figure label="Approval rate" value={percent(rate)} />
        <Figure label="Days recorded" value={String(data.days_recorded ?? 0)} />
      </div>

      <ChartFrame
        title="Hours over the last 6 months"
        description="Recorded against approved. Only approved hours earn an amount."
        columns={["Month", "Total hours", "Approved hours", "Approval rate"]}
        rows={trend.map((t) => [
          t.full,
          t.total.toFixed(2),
          t.approved.toFixed(2),
          percent(approvalRate(t.approved, t.total)),
        ])}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={AXIS.grid} vertical={false} />
            <XAxis dataKey="month" {...axisProps} />
            <YAxis {...axisProps} width={48} />
            <Tooltip
              content={<ChartTooltip format={(v) => `${v.toFixed(2)} h`} />}
              cursor={{ stroke: AXIS.grid }}
            />
            <Legend
              iconType="plainline"
              wrapperStyle={{ fontSize: 12, color: AXIS.tick, paddingTop: 8 }}
            />
            <Line
              type="monotone"
              dataKey="total"
              name="Total hours"
              stroke={SERIES.one}
              {...LINE}
            />
            <Line
              type="monotone"
              dataKey="approved"
              name="Approved hours"
              stroke={SERIES.two}
              {...LINE}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>

      {/* Amount is a different scale from hours, so it gets its own chart.
          Never two y-axes on one plot. */}
      <ChartFrame
        title="Amount over the last 6 months"
        description="What the CRM owed for each month."
        columns={["Month", "Amount"]}
        rows={trend.map((t) => [t.full, money(t.amount, currency)])}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trend} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={AXIS.grid} vertical={false} />
            <XAxis dataKey="month" {...axisProps} />
            <YAxis {...axisProps} width={64} />
            <Tooltip
              content={<ChartTooltip format={(v) => money(v, currency)} />}
              cursor={{ fill: "oklch(0.96 0.005 265)" }}
            />
            <Bar dataKey="amount" name="Amount" fill={SERIES.one} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>

      <div>
        <h3 className="mb-3 font-semibold">Each employee in {monthLabel(month)}</h3>
        <DataTable
          columns={columns}
          data={data.employees ?? []}
          searchPlaceholder="Search employees"
          empty="No hours recorded by any employee this month."
        />
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="text-sm text-[var(--muted-foreground)]">{label}</div>
        <div className="tabular mt-1 text-2xl font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}
