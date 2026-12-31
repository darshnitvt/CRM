"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isoDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** The design's .form-grid: two columns, one on a phone, 14px apart. */
const FORM_GRID = "grid grid-cols-1 gap-3.5 min-[621px]:grid-cols-2";
const FULL_FIELD = "min-[621px]:col-span-2";
const ERROR = "mt-1 text-[13px] font-semibold text-[var(--red-dark)]";

const deviceSchema = z.object({
  hotel_id: z.string().min(1, "Choose a hotel."),
  model: z.string().optional(),
  serial_number: z.string().optional(),
});
type DeviceValues = z.infer<typeof deviceSchema>;

export function NewDeviceDialog({
  hotels,
  defaultHotelId,
  full = false,
  onDone,
}: {
  hotels: Array<{ id: string; hotel_code: string; name: string }>;
  defaultHotelId: string;
  /** Fill the width of its panel, as the design's in-panel button does. */
  full?: boolean;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DeviceValues>({
    resolver: zodResolver(deviceSchema),
    defaultValues: { hotel_id: defaultHotelId },
  });

  async function onSubmit(values: DeviceValues) {
    setError(null);
    const db = createClient();
    const { error } = await db.from("devices").insert({
      hotel_id: values.hotel_id,
      model: values.model || null,
      serial_number: values.serial_number || null,
    });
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
      <Button className={cn(full && "w-full")} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add device
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add device"
        description="The Device ID is made automatically from the hotel number."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className={FORM_GRID}>
            <div className={FULL_FIELD}>
              <Label htmlFor="hotel_id" className="mb-1">
                Hotel
              </Label>
              <Select id="hotel_id" aria-invalid={!!errors.hotel_id} {...register("hotel_id")}>
                <option value="">Choose a hotel</option>
                {hotels.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hotel_code} — {h.name}
                  </option>
                ))}
              </Select>
              {errors.hotel_id ? <p className={ERROR}>{errors.hotel_id.message}</p> : null}
            </div>

            <div>
              <Label htmlFor="model" className="mb-1">
                Model
              </Label>
              <Input id="model" {...register("model")} />
            </div>

            <div>
              <Label htmlFor="serial_number" className="mb-1">
                Serial number
              </Label>
              <Input id="serial_number" {...register("serial_number")} />
            </div>

            <p className={cn("text-[14px] text-[var(--text-muted)]", FULL_FIELD)}>
              A device has an ID and no name, because the Minute app receives the ID.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="max-[621px]:w-full"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="max-[621px]:w-full">
              {isSubmitting ? <Loader2 className="animate-spin" /> : <Plus aria-hidden />}
              Add device
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

const assignSchema = z.object({
  employee_id: z.string().min(1, "Choose an employee."),
  starts_on: z.string().min(1, "Enter the first day of use."),
});
type AssignValues = z.infer<typeof assignSchema>;

export function AssignDeviceDialog({
  device,
  onDone,
}: {
  device: { id: string; device_code: string; hotel_id: string };
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Array<{ id: string; employee_code: string; full_name: string }>>([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AssignValues>({
    resolver: zodResolver(assignSchema),
    defaultValues: { starts_on: isoDate() },
  });

  async function openDialog() {
    setOpen(true);
    const db = createClient();
    const { data } = await db
      .from("employees")
      .select("id, employee_code, full_name")
      .eq("hotel_id", device.hotel_id)
      .eq("status", "active")
      .order("employee_code");
    setEmployees(data ?? []);
  }

  async function onSubmit(values: AssignValues) {
    setError(null);
    const db = createClient();

    const { error } = await db.from("device_assignments").insert({
      hotel_id: device.hotel_id,
      device_id: device.id,
      employee_id: values.employee_id,
      starts_on: values.starts_on,
    });
    if (error) {
      setError(
        error.message.includes("overlap") || error.message.includes("exclusion")
          ? "This device is already assigned for those dates. End the current assignment first."
          : error.message,
      );
      return;
    }

    await db.from("devices").update({ status: "assigned" }).eq("id", device.id);
    reset();
    setOpen(false);
    onDone();
  }

  return (
    <>
      <Button size="sm" variant="outline" className="max-[621px]:flex-1" onClick={openDialog}>
        Assign
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Assign ${device.device_code}`}
        description="Only approved employees of this hotel can be chosen."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className={FORM_GRID}>
            <div className={FULL_FIELD}>
              <Label htmlFor="employee_id" className="mb-1">
                Employee
              </Label>
              <Select
                id="employee_id"
                aria-invalid={!!errors.employee_id}
                {...register("employee_id")}
              >
                <option value="">Choose an employee</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employee_code} — {e.full_name}
                  </option>
                ))}
              </Select>
              {errors.employee_id ? <p className={ERROR}>{errors.employee_id.message}</p> : null}
              {employees.length === 0 ? (
                <p className="mt-1 text-[14px] text-[var(--text-muted)]">
                  This hotel has no approved employees yet.
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="starts_on" className="mb-1">
                First day
              </Label>
              <Input
                id="starts_on"
                type="date"
                aria-invalid={!!errors.starts_on}
                {...register("starts_on")}
              />
              {errors.starts_on ? <p className={ERROR}>{errors.starts_on.message}</p> : null}
            </div>

            <p className={cn("text-[14px] text-[var(--text-muted)]", FULL_FIELD)}>
              A device can be with one employee at a time. End the current use to free it.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="max-[621px]:w-full"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="max-[621px]:w-full">
              {isSubmitting ? <Loader2 className="animate-spin" /> : <Check aria-hidden />}
              Assign device
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
