"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Referral } from "@/lib/database.types";

const schema = z
  .object({
    hotel_id: z.string().min(1, "Choose the referred hotel."),
    referred_by: z.string().optional(),
    paid_by: z.string().optional(),
    method: z.enum(["fixed_monthly", "percent_of_amount", "per_hour"]),
    value: z.coerce.number({ message: "Enter a value." }).min(0, "It cannot be negative."),
    starts_on: z.string().min(1, "Enter the first day it applies."),
    ends_on: z.string().optional(),
  })
  .refine((v) => v.method !== "percent_of_amount" || Number(v.value) <= 100, {
    message: "A percentage cannot be more than 100.",
    path: ["value"],
  });

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

export function ReferralDialog({
  hotels,
  existing,
  onDone,
}: {
  hotels: Array<{ id: string; hotel_code: string; name: string }>;
  existing?: Referral | null;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      hotel_id: existing?.hotel_id ?? "",
      referred_by: existing?.referred_by ?? "",
      paid_by: existing?.paid_by ?? "",
      method: existing?.method ?? "per_hour",
      value: existing?.value ?? 0,
      starts_on: existing?.starts_on ?? new Date().toISOString().slice(0, 10),
      ends_on: existing?.ends_on ?? "",
    },
  });

  const method = watch("method");
  const valueLabel =
    method === "fixed_monthly"
      ? "Amount each month"
      : method === "percent_of_amount"
        ? "Percentage of the hotel's amount"
        : "Amount for each approved hour";

  async function onSubmit(values: Values) {
    setError(null);
    const db = createClient();

    const payload = {
      hotel_id: values.hotel_id,
      referred_by: values.referred_by || null,
      paid_by: values.paid_by || null,
      method: values.method,
      value: Number(values.value),
      starts_on: values.starts_on,
      ends_on: values.ends_on || null,
    };

    const { error } = existing
      ? await db.from("referrals").update(payload).eq("id", existing.id)
      : await db.from("referrals").insert(payload);

    if (error) {
      setError(error.message);
      return;
    }

    reset();
    setOpen(false);
    onDone();
  }

  return (
    <>
      <Button
        variant={existing ? "outline" : "default"}
        size={existing ? "sm" : "default"}
        onClick={() => setOpen(true)}
      >
        {existing ? "Edit" : <><Plus /> Add referral</>}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={existing ? "Edit referral" : "Add a referral"}
        description="Every term can be changed later."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="hotel_id">Referred hotel</Label>
            <Select id="hotel_id" {...register("hotel_id")}>
              <option value="">Choose a hotel</option>
              {hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.hotel_code} — {h.name}
                </option>
              ))}
            </Select>
            <p className="text-xs text-[var(--muted-foreground)]">
              The hotel whose data earns the commission.
            </p>
            {errors.hotel_id ? (
              <p className="text-xs text-[var(--destructive)]">{errors.hotel_id.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="referred_by">Referred by</Label>
              <Input id="referred_by" {...register("referred_by")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="paid_by">Paid by</Label>
              <Input id="paid_by" {...register("paid_by")} />
              <p className="text-xs text-[var(--muted-foreground)]">Who pays the CRM.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="method">How it is worked out</Label>
            <Select id="method" {...register("method")}>
              <option value="per_hour">Amount for each approved hour</option>
              <option value="percent_of_amount">Percentage of the hotel&apos;s amount</option>
              <option value="fixed_monthly">Fixed amount each month</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="value">{valueLabel}</Label>
            <Input id="value" type="number" step="0.01" min="0" {...register("value")} />
            {errors.value ? (
              <p className="text-xs text-[var(--destructive)]">{String(errors.value.message)}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="starts_on">From</Label>
              <Input id="starts_on" type="date" {...register("starts_on")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ends_on">Until</Label>
              <Input id="ends_on" type="date" {...register("ends_on")} />
              <p className="text-xs text-[var(--muted-foreground)]">Leave empty for no end.</p>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save referral
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
