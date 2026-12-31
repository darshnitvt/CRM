"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isoDate } from "@/lib/format";
import { rpc } from "@/lib/api/rpc";
import { cn } from "@/lib/utils";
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
  full = false,
  variant = "outline",
  onDone,
}: {
  hotelId: string;
  employeeId?: string | null;
  label: string;
  /** Fill the width of its panel, as the design's in-panel save button does. */
  full?: boolean;
  variant?: "default" | "outline";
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
    defaultValues: { hourly_rate: 0, effective_from: isoDate() },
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
      <Button
        type="button"
        variant={variant}
        size={full ? "default" : "sm"}
        className={cn(full && "w-full")}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} title={label}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div>
            <Label htmlFor="hourly_rate" className="mb-1">
              Rate per hour
            </Label>
            <Input
              id="hourly_rate"
              type="number"
              step="0.01"
              min="0"
              aria-invalid={!!errors.hourly_rate}
              {...register("hourly_rate")}
            />
            {errors.hourly_rate ? (
              <p className="mt-1 text-[13px] font-semibold text-[var(--red-dark)]">
                {errors.hourly_rate.message}
              </p>
            ) : null}
          </div>

          <div>
            <Label htmlFor="effective_from" className="mb-1">
              From
            </Label>
            <Input
              id="effective_from"
              type="date"
              aria-invalid={!!errors.effective_from}
              {...register("effective_from")}
            />
            <p className="mt-1 text-[14px] text-[var(--text-muted)]">
              The rate cannot start inside a month that is already locked.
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
              Save rate
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
