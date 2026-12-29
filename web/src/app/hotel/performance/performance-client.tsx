"use client";

import { useState } from "react";
import { MonthNav } from "@/components/month-nav";
import { PerformanceView } from "@/components/performance/performance-view";
import { monthStart } from "@/lib/format";

export function HotelPerformanceClient({ hotelId }: { hotelId: string }) {
  const [month, setMonth] = useState(monthStart());

  return (
    <div className="space-y-5">
      <MonthNav month={month} onChange={setMonth} />
      <PerformanceView hotelId={hotelId} month={month} />
    </div>
  );
}
