import { AdminPerformanceClient } from "./performance-client";

export const instant = false;

/*
  The month control sits beside the title in the design, and the month is state
  the client part holds, so the header is rendered there rather than here.
*/
export default function AdminPerformancePage() {
  return <AdminPerformanceClient />;
}
