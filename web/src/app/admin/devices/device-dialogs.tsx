"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";

const deviceSchema = z.object({
  hotel_id: z.string().min(1, "Choose a hotel."),
  model: z.string().optional(),
  serial_number: z.string().optional(),
});
type DeviceValues = z.infer<typeof deviceSchema>;

export function NewDeviceDialog({
  hotels,
  defaultHotelId,
  onDone,
}: {
  hotels: Array<{ id: string; hotel_code: string; name: string }>;
  defaultHotelId: string;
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
      <Button onClick={() => setOpen(true)}>Add device</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add a device"
        description="The Device ID is created automatically from the hotel number."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="hotel_id">Hotel</Label>
            <Select id="hotel_id" {...register("hotel_id")}>
              <option value="">Choose a hotel</option>
              {hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.hotel_code} — {h.name}
                </option>
              ))}
            </Select>
            {errors.hotel_id ? (
              <p className="text-xs text-[var(--destructive)]">{errors.hotel_id.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="model">Model</Label>
            <Input id="model" {...register("model")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="serial_number">Serial number</Label>
            <Input id="serial_number" {...register("serial_number")} />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save device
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
    defaultValues: { starts_on: new Date().toISOString().slice(0, 10) },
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
      <Button size="sm" variant="outline" onClick={openDialog}>
        Assign
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Assign ${device.device_code}`}
        description="Only approved employees of this hotel can be chosen."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="employee_id">Employee</Label>
            <Select id="employee_id" {...register("employee_id")}>
              <option value="">Choose an employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_code} — {e.full_name}
                </option>
              ))}
            </Select>
            {errors.employee_id ? (
              <p className="text-xs text-[var(--destructive)]">{errors.employee_id.message}</p>
            ) : null}
            {employees.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                This hotel has no approved employees yet.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="starts_on">First day of use</Label>
            <Input id="starts_on" type="date" {...register("starts_on")} />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Assign device
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
