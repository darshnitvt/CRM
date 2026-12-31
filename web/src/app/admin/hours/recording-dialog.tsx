"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isoDate } from "@/lib/format";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Recording } from "@/lib/database.types";

/** Time is typed in hours for convenience and stored in minutes. */
const schema = z
  .object({
    hotel_id: z.string().min(1, "Choose a hotel."),
    employee_id: z.string().min(1, "Choose an employee."),
    device_id: z.string().optional(),
    work_date: z.string().min(1, "Enter the day of the work."),
    total_hours: z.coerce
      .number({ message: "Enter the hours recorded." })
      .gt(0, "Recorded time must be more than zero.")
      .max(24, "A day cannot hold more than 24 hours."),
    approved_hours: z.union([z.coerce.number().min(0), z.literal("")]).optional(),
    notes: z.string().optional(),
  })
  .refine(
    (v) =>
      v.approved_hours === "" ||
      v.approved_hours === undefined ||
      Number(v.approved_hours) <= Number(v.total_hours),
    { message: "Approved time cannot be more than recorded time.", path: ["approved_hours"] },
  );

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

export function RecordingDialog({
  hotels,
  existing,
  open,
  onClose,
  onDone,
}: {
  hotels: Array<{ id: string; hotel_code: string; name: string }>;
  existing?: Recording | null;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Array<{ id: string; employee_code: string; full_name: string }>>([]);
  const [devices, setDevices] = useState<Array<{ id: string; device_code: string }>>([]);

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
      employee_id: existing?.employee_id ?? "",
      device_id: existing?.device_id ?? "",
      work_date: existing?.work_date ?? isoDate(),
      total_hours: existing ? existing.total_minutes / 60 : 0,
      approved_hours:
        existing?.approved_minutes == null ? "" : existing.approved_minutes / 60,
      notes: existing?.notes ?? "",
    },
  });

  const hotelId = watch("hotel_id");

  useEffect(() => {
    if (!hotelId) {
      setEmployees([]);
      setDevices([]);
      return;
    }
    const db = createClient();
    (async () => {
      const [emp, dev] = await Promise.all([
        db
          .from("employees")
          .select("id, employee_code, full_name")
          .eq("hotel_id", hotelId)
          .eq("status", "active")
          .order("employee_code"),
        db.from("devices").select("id, device_code").eq("hotel_id", hotelId).order("device_code"),
      ]);
      setEmployees(emp.data ?? []);
      setDevices(dev.data ?? []);
    })();
  }, [hotelId]);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function onSubmit(values: Values) {
    setError(null);
    const db = createClient();

    const payload = {
      hotel_id: values.hotel_id,
      employee_id: values.employee_id,
      device_id: values.device_id || null,
      work_date: values.work_date,
      total_minutes: Math.round(Number(values.total_hours) * 60),
      approved_minutes:
        values.approved_hours === "" || values.approved_hours === undefined
          ? null
          : Math.round(Number(values.approved_hours) * 60),
      notes: values.notes || null,
      source: "manual" as const,
    };

    const { error } = existing
      ? await db.from("recordings").update(payload).eq("id", existing.id)
      : await db.from("recordings").insert(payload);

    if (error) {
      setError(
        /locked/i.test(error.message)
          ? "This month is locked, so its hours cannot be changed. Unlock the month first."
          : error.message,
      );
      return;
    }

    reset();
    onClose();
    onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={existing ? "Edit hours" : "Add hours"}
      description="Enter time in hours. It is stored in minutes, so nothing is lost to rounding."
      className="rounded-[28px] max-h-[calc(100dvh-2rem)] overflow-y-auto"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="hotel_id">Hotel</Label>
          <Select id="hotel_id" disabled={!!existing} {...register("hotel_id")}>
            <option value="">Choose a hotel</option>
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.hotel_code} — {h.name}
              </option>
            ))}
          </Select>
          {errors.hotel_id ? (
            <p className="text-[13px] text-[var(--red-dark)]">{errors.hotel_id.message}</p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="employee_id">Employee</Label>
            <Select id="employee_id" {...register("employee_id")}>
              <option value="">Choose an employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_code}
                </option>
              ))}
            </Select>
            {errors.employee_id ? (
              <p className="text-[13px] text-[var(--red-dark)]">{errors.employee_id.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="device_id">Device</Label>
            <Select id="device_id" {...register("device_id")}>
              <option value="">No device</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.device_code}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="work_date">Day of the work</Label>
          <Input id="work_date" type="date" {...register("work_date")} />
          {errors.work_date ? (
            <p className="text-[13px] text-[var(--red-dark)]">{errors.work_date.message}</p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="total_hours">Hours recorded</Label>
            <Input id="total_hours" type="number" step="0.25" min="0" {...register("total_hours")} />
            {errors.total_hours ? (
              <p className="text-[13px] text-[var(--red-dark)]">{errors.total_hours.message}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="approved_hours">Hours approved</Label>
            <Input
              id="approved_hours"
              type="number"
              step="0.25"
              min="0"
              placeholder="Leave empty if not reviewed"
              {...register("approved_hours")}
            />
            {errors.approved_hours ? (
              <p className="text-[13px] text-[var(--red-dark)]">
                {String(errors.approved_hours.message)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notes">Internal note</Label>
          <Textarea id="notes" rows={2} {...register("notes")} />
          <p className="text-[13px] text-[var(--text-muted)]">Never shown to Niyojan.</p>
        </div>

        <p className="text-[13px] text-[var(--text-muted)]">
          Approved hours can never be more than recorded hours.
        </p>

        <div className="flex flex-wrap justify-end gap-2.5 max-[621px]:[&>*]:flex-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Add hours"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
