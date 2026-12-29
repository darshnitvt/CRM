import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { HotelEmployeesClient } from "./hotel-employees-client";

export const instant = false;

export default async function HotelEmployeesPage() {
  const { profile } = await requireRole("hotel_admin");
  return (
    <>
      <PageHeader
        title="Employees"
        description="Add and edit your employees. A new employee waits for Super Admin approval before hours can be matched to it."
      />
      <HotelEmployeesClient hotelId={profile.hotel_id!} />
    </>
  );
}
