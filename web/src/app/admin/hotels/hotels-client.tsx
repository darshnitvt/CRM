"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { NewHotelDialog } from "./new-hotel-dialog";
import { shortDate } from "@/lib/format";
import type { Hotel } from "@/lib/database.types";

type Row = Pick<
  Hotel,
  "id" | "hotel_code" | "name" | "city" | "country" | "currency" | "onboarded_on" | "status" | "login_email"
>;

export function HotelsClient() {
  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name, city, country, currency, onboarded_on, status, login_email")
      .order("hotel_no", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Row[];
  }, []);

  const columns = useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        accessorKey: "hotel_code",
        header: "Hotel ID",
        cell: ({ row }) => (
          <Link
            href={`/admin/hotels/${row.original.id}`}
            className="tabular font-mono text-xs font-medium text-[var(--primary)] hover:underline"
          >
            {row.original.hotel_code}
          </Link>
        ),
      },
      { accessorKey: "name", header: "Name" },
      {
        id: "place",
        header: "Place",
        accessorFn: (r) => [r.city, r.country].filter(Boolean).join(", "),
        cell: ({ getValue }) => (getValue() as string) || "—",
      },
      { accessorKey: "currency", header: "Currency" },
      {
        accessorKey: "onboarded_on",
        header: "Joined",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        accessorKey: "login_email",
        header: "Login",
        cell: ({ getValue }) => (
          <span className="text-xs text-[var(--muted-foreground)]">
            {(getValue() as string) || "Not created"}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusBadge value={getValue() as string} />,
      },
    ],
    [],
  );

  if (loading) return <LoadingState label="Loading hotels" />;
  if (error) return <ErrorState error={error} />;

  return (
    <DataTable
      columns={columns}
      data={data ?? []}
      searchPlaceholder="Search hotels"
      empty="No hotels yet. Add the first one to create its Hotel ID."
      toolbar={
        <div className="ml-auto">
          <NewHotelDialog onCreated={reload} />
        </div>
      }
    />
  );
}
