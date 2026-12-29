import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { UploadClient } from "./upload-client";

export const instant = false;

export default function UploadHoursPage() {
  return (
    <>
      <Link
        href="/admin/hours"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Hours
      </Link>
      <PageHeader
        title="Upload hours"
        description="Pick one or more CSV or Excel files, or a whole folder. Rows are checked before anything is saved."
      />
      <UploadClient />
    </>
  );
}
