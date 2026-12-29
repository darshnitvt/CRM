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
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Employee } from "@/lib/database.types";

const schema = z.object({
  full_name: z.string().min(1, "Enter the employee's name."),
  job_title: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("Enter a valid email address.").optional().or(z.literal("")),
  joined_on: z.string().optional(),
});

type Values = z.infer<typeof schema>;

export function EmployeeDialog({
  hotelId,
  existing,
  open,
  onClose,
  onDone,
}: {
  hotelId: string;
  existing?: Employee | null;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: existing?.full_name ?? "",
      job_title: existing?.job_title ?? "",
      phone: existing?.phone ?? "",
      email: existing?.email ?? "",
      joined_on: existing?.joined_on ?? "",
    },
  });

  async function onSubmit(values: Values) {
    setError(null);
    const db = createClient();

    const payload = {
      full_name: values.full_name,
      job_title: values.job_title || null,
      phone: values.phone || null,
      email: values.email || null,
      joined_on: values.joined_on || null,
    };

    const { error } = existing
      ? await db.from("employees").update(payload).eq("id", existing.id)
      : await db.from("employees").insert({ ...payload, hotel_id: hotelId });

    if (error) {
      setError(error.message);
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
      title={existing ? "Edit employee" : "Add an employee"}
      description={
        existing
          ? "The Employee ID cannot be changed."
          : "The Employee ID is created automatically. The Super Admin approves the employee before hours count."
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="full_name">Name</Label>
          <Input id="full_name" aria-invalid={!!errors.full_name} {...register("full_name")} />
          {errors.full_name ? (
            <p className="text-xs text-[var(--destructive)]">{errors.full_name.message}</p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="job_title">Job</Label>
            <Input id="job_title" {...register("job_title")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="joined_on">Joining date</Label>
            <Input id="joined_on" type="date" {...register("joined_on")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" {...register("phone")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" {...register("email")} />
            {errors.email ? (
              <p className="text-xs text-[var(--destructive)]">{errors.email.message}</p>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Add employee"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
