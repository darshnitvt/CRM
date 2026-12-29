"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const schema = z.object({
  hourly_rate: z.coerce.number({ message: "Enter a rate." }).min(0, "The rate cannot be negative."),
  effective_from: z.string().min(1, "Enter the first day the rate applies."),
});

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

/**
 * set_hourly_rate closes the old rate and opens a new one from a date, so past
 * months keep the rate they were paid at. A rate cannot start inside a locked month.
 */
export function SetRateDialog({
  hotelId,
  employeeId = null,
  label,
  trigger,
  onDone,
}: {
  hotelId: string;
  employeeId?: string | null;
  label: string;
  trigger?: React.ReactNode;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: { hourly_rate: 0, effective_from: new Date().toISOString().slice(0, 10) },
  });

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await rpc.setHourlyRate(createClient(), {
        hotelId,
        employeeId,
        rate: values.hourly_rate,
        from: values.effective_from,
      });
      reset();
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <span onClick={() => setOpen(true)}>
        {trigger ?? (
          <Button variant="outline" size="sm">
            {label}
          </Button>
        )}
      </span>

      <Dialog open={open} onClose={() => setOpen(false)} title={label}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="hourly_rate">Rate for one approved hour</Label>
            <Input
              id="hourly_rate"
              type="number"
              step="0.01"
              min="0"
              aria-invalid={!!errors.hourly_rate}
              {...register("hourly_rate")}
            />
            {errors.hourly_rate ? (
              <p className="text-xs text-[var(--destructive)]">{errors.hourly_rate.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="effective_from">Applies from</Label>
            <Input
              id="effective_from"
              type="date"
              aria-invalid={!!errors.effective_from}
              {...register("effective_from")}
            />
            <p className="text-xs text-[var(--muted-foreground)]">
              The rate cannot start inside a month that is already locked.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save rate
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
