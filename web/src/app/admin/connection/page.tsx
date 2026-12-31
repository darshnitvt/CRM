import Link from "next/link";
import { Upload } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ConnectionClient } from "./connection-client";

export const instant = false;

export default function ConnectionPage() {
  return (
    <>
      <PageHeader
        title="Minute app"
        description="How hours reach TVT-CRM."
        actions={
          <Button variant="outline" asChild>
            <Link href="/admin/hours/upload">
              <Upload aria-hidden />
              Upload hours
            </Link>
          </Button>
        }
      />
      <ConnectionClient />
    </>
  );
}
