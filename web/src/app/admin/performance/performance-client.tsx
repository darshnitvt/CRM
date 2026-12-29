"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type HotelPerformanceRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { ChartFrame } from "@/components/charts/chart-frame";
import { ChartTooltip } from "@/components/charts/tooltip";
import { AXIS, SERIES, axisProps } from "@/components/charts/theme";
import { PerformanceView } from "@/components/performance/performance-view";
import { ErrorState, LoadingState } from "@/components/states";
import { Select } from "@/components/ui/select";
import { hours, money, monthStart, percent } from "@/lib/format";

export function AdminPerformanceClient() {
  const [month, setMonth] = useState(monthStart());
  const [hotelId, setHotelId] = useState("");

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name, currency")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string; currency: string }>;
  }, []);

  const { data, error, loading } = useAsync<HotelPerformanceRow[]>(
    async () => (await rpc.performanceByHotel(createClient(), month)) ?? [],
    [month],
  );

  const rows = data ?? [];
  const currency = rows[0]?.currency ?? "USD";

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        hotel: r.hotel_code,
        amount: Number(r.amount ?? 0),
        previous: Number(r.previous_amount ?? 0),
      })),
    [rows],
  );

  const columns = useMemo<ColumnDef<HotelPerformanceRow, unknown>[]>(
    () => [
      {
        accessorKey: "hotel_code",
        header: "Hotel",
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.hotel_code}</span>
            <span className="block text-[var(--muted-foreground)]">{row.original.name}</span>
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
        accessorKey: "approval_rate",
        header: "Approval rate",
        cell: ({ getValue }) => <span className="tabular">{percent(getValue() as number)}</span>,
      },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ row }) => (
          <span className="tabular font-medium">
            {money(row.original.amount, row.original.currency)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <MonthNav month={month} onChange={setMonth} />
        <Select
          aria-label="Look at one hotel"
          value={hotelId}
          onChange={(e) => setHotelId(e.target.value)}
          className="ml-auto w-64"
        >
          <option value="">All hotels side by side</option>
          {(hotels.data ?? []).map((h) => (
            <option key={h.id} value={h.id}>
              {h.hotel_code} — {h.name}
            </option>
          ))}
        </Select>
      </div>

      {hotelId ? (
        <PerformanceView
          hotelId={hotelId}
          month={month}
          currency={(hotels.data ?? []).find((h) => h.id === hotelId)?.currency ?? "USD"}
        />
      ) : loading ? (
        <LoadingState label="Comparing hotels" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <>
          <ChartFrame
            title="Amount by hotel"
            description="This month against last month."
            columns={["Hotel", "This month", "Last month"]}
            rows={chartData.map((d) => [
              d.hotel,
              money(d.amount, currency),
              money(d.previous, currency),
            ])}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={AXIS.grid} vertical={false} />
                <XAxis dataKey="hotel" {...axisProps} />
                <YAxis {...axisProps} width={64} />
                <Tooltip
                  content={<ChartTooltip format={(v) => money(v, currency)} />}
                  cursor={{ fill: "oklch(0.96 0.005 265)" }}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: AXIS.tick, paddingTop: 8 }} />
                {/* 2px gap between adjacent bars comes from barGap below. */}
                <Bar
                  dataKey="amount"
                  name="This month"
                  fill={SERIES.one}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="previous"
                  name="Last month"
                  fill={SERIES.two}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartFrame>

          <DataTable
            columns={columns}
            data={rows}
            searchPlaceholder="Search hotels"
            empty="No hours recorded by any hotel this month."
          />
        </>
      )}
    </div>
  );
}
