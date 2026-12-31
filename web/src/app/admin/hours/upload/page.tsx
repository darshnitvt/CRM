import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { UploadClient } from "./upload-client";

export const instant = false;

export default function UploadHoursPage() {
  return (
    <>
      <div className="mb-4">
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/hours">
            <ArrowLeft aria-hidden />
            Hours
          </Link>
        </Button>
      </div>
      <PageHeader
        title="Upload hours"
        description="Pick one or more CSV or Excel files, or a whole folder. Rows are checked before anything is saved."
      />
      <UploadClient />
    </>
  );
}
