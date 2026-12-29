"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";

const CATEGORIES = ["hours", "ids", "amounts", "device", "login", "other"] as const;

const schema = z.object({
  category: z.enum(CATEGORIES),
  subject: z.string().min(1, "Enter a short title."),
  description: z.string().min(1, "Describe the problem."),
  employee_code: z.string().optional(),
  device_code: z.string().optional(),
  hotel_code: z.string().optional(),
});

type Values = z.infer<typeof schema>;

/**
 * Hotels write straight to the tickets table, which Row Level Security limits
 * to their own hotel. Niyojan goes through niyojan_raise_ticket, because it
 * knows CRM IDs only and has no access to the tables behind them.
 */
export function RaiseTicketDialog({
  mode,
  hotelId,
  onDone,
}: {
  mode: "hotel" | "niyojan";
  hotelId?: string | null;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { category: "other", subject: "", description: "" },
  });

  async function onSubmit(values: Values) {
    setError(null);
    const db = createClient();

    try {
      if (mode === "niyojan") {
        await rpc.niyojanRaiseTicket(db, {
          subject: values.subject,
          description: values.description,
          category: values.category,
          hotelCode: values.hotel_code || null,
          employeeCode: values.employee_code || null,
          deviceCode: values.device_code || null,
        });
      } else {
        let employeeId: string | null = null;
        let deviceId: string | null = null;

        if (values.employee_code) {
          const { data } = await db
            .from("employees")
            .select("id")
            .eq("employee_code", values.employee_code.trim())
            .maybeSingle();
          if (!data) throw new Error(`No employee with the ID ${values.employee_code}.`);
          employeeId = (data as { id: string }).id;
        }
        if (values.device_code) {
          const { data } = await db
            .from("devices")
            .select("id")
            .eq("device_code", values.device_code.trim())
            .maybeSingle();
          if (!data) throw new Error(`No device with the ID ${values.device_code}.`);
          deviceId = (data as { id: string }).id;
        }

        const { error } = await db.from("tickets").insert({
          source: "hotel",
          hotel_id: hotelId,
          employee_id: employeeId,
          device_id: deviceId,
          category: values.category,
          subject: values.subject,
          description: values.description,
        });
        if (error) throw new Error(error.message);
      }

      reset();
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Raise a ticket
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Raise a ticket"
        description={
          mode === "niyojan"
            ? "Use CRM IDs. The Super Admin will reply here."
            : "The Super Admin will see this and reply here."
        }
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="category">What is it about</Label>
            <Select id="category" {...register("category")}>
              <option value="hours">Hours</option>
              <option value="ids">IDs</option>
              <option value="amounts">Amounts</option>
              <option value="device">Device</option>
              <option value="login">Login</option>
              <option value="other">Something else</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subject">Short title</Label>
            <Input id="subject" aria-invalid={!!errors.subject} {...register("subject")} />
            {errors.subject ? (
              <p className="text-xs text-[var(--destructive)]">{errors.subject.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">What happened</Label>
            <Textarea
              id="description"
              rows={4}
              aria-invalid={!!errors.description}
              {...register("description")}
            />
            {errors.description ? (
              <p className="text-xs text-[var(--destructive)]">{errors.description.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {mode === "niyojan" ? (
              <div className="space-y-1.5">
                <Label htmlFor="hotel_code">Hotel ID</Label>
                <Input id="hotel_code" placeholder="HTL-0001" {...register("hotel_code")} />
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="employee_code">Employee ID</Label>
              <Input id="employee_code" placeholder="EMP-0001-001" {...register("employee_code")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="device_code">Device ID</Label>
              <Input id="device_code" placeholder="DEV-0001-01" {...register("device_code")} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Send ticket
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
