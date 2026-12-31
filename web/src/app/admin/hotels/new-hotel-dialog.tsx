"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Copy, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { isoDate, monthStart } from "@/lib/format";

/**
 * Workflow 4.1: enter owner, hotel and address, then set the hourly rate.
 * The Hotel ID is made by the database, so it is never asked for here.
 */
const schema = z.object({
  name: z.string().min(1, "Enter the hotel name."),
  phone: z.string().optional(),
  email: z.string().email("Enter a valid email address.").optional().or(z.literal("")),
  address_line: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  postal_code: z.string().optional(),
  onboarded_on: z.string().min(1, "Enter the joining date."),
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/, "Use a 3-letter code, for example USD."),
  employee_count: z.coerce
    .number({ message: "Enter a number." })
    .int("Whole people only.")
    .min(0, "That cannot be negative.")
    .optional(),
  minute_app_users: z.coerce
    .number({ message: "Enter a number." })
    .int("Whole people only.")
    .min(0, "That cannot be negative.")
    .optional(),
  owner_name: z.string().min(1, "Enter the owner's name."),
  owner_phone: z.string().optional(),
  owner_email: z.string().email("Enter a valid email address.").optional().or(z.literal("")),
  hourly_rate: z.coerce
    .number({ message: "Enter the hourly rate." })
    .min(0, "The rate cannot be negative."),
});

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

/** This form has two columns, so it is wider than the usual dialog. */
const SHEET = "w-[min(44rem,calc(100vw-2rem))]";

/** The design's .form-grid: two columns, one on a phone, 14px apart. */
const FORM_GRID = "grid grid-cols-1 gap-3.5 min-[621px]:grid-cols-2";

export function NewHotelDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /*
    The hotel the database just saved, held so its new ID can be shown and
    copied before the dialog closes. The ID is made by the database on insert,
    so this is the first and only moment it comes back - if the dialog simply
    closed, whoever added the hotel would have to go and look it up.
  */
  const [saved, setSaved] = useState<{ code: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const form = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      onboarded_on: isoDate(),
      currency: "USD",
      owner_name: "",
      hourly_rate: 0,
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  async function onSubmit(values: Values) {
    setError(null);
    const db = createClient();

    const { data: hotel, error: hotelError } = await db
      .from("hotels")
      .insert({
        name: values.name,
        phone: values.phone || null,
        email: values.email || null,
        address_line: values.address_line || null,
        city: values.city || null,
        state: values.state || null,
        country: values.country || null,
        postal_code: values.postal_code || null,
        onboarded_on: values.onboarded_on,
        currency: values.currency.toUpperCase(),
        employee_count: values.employee_count ?? null,
        minute_app_users: values.minute_app_users ?? null,
      })
      .select("id, hotel_code")
      .single();

    if (hotelError || !hotel) {
      setError(hotelError?.message ?? "The hotel could not be saved.");
      return;
    }

    const { error: ownerError } = await db.from("hotel_owners").insert({
      hotel_id: hotel.id,
      full_name: values.owner_name,
      phone: values.owner_phone || null,
      email: values.owner_email || null,
      is_primary: true,
    });
    if (ownerError) {
      setError(`The hotel was saved as ${hotel.hotel_code}, but the owner was not: ${ownerError.message}`);
      return;
    }

    try {
      await rpc.setHourlyRate(db, {
        hotelId: hotel.id,
        rate: values.hourly_rate,
        from: monthStart(),
      });
    } catch (e) {
      setError(
        `The hotel was saved as ${hotel.hotel_code}, but the rate was not: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      return;
    }

    reset();
    setSaved({ code: hotel.hotel_code, name: values.name });
    setCopied(false);
    onCreated();
  }

  function finish() {
    setSaved(null);
    setCopied(false);
    setOpen(false);
  }

  async function copyCode() {
    if (!saved) return;
    try {
      await navigator.clipboard.writeText(saved.code);
      setCopied(true);
    } catch {
      // Clipboard access can be refused, and silently doing nothing would look
      // like the button is broken. The ID is selectable on screen either way.
      setError("The ID could not be copied. Select it and copy it by hand.");
    }
  }

  function field(
    name: keyof Values,
    label: string,
    props: React.ComponentProps<"input"> = {},
    full = false,
  ) {
    return (
      <div className={full ? "min-[621px]:col-span-2" : undefined}>
        <Label htmlFor={name} className="mb-1">
          {label}
        </Label>
        <Input id={name} aria-invalid={!!errors[name]} {...register(name)} {...props} />
        {errors[name] ? (
          <p className="mt-1 text-[13px] font-semibold text-[var(--red-dark)]">
            {String(errors[name]?.message)}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add hotel
      </Button>

      <Dialog
        open={open}
        onClose={saved ? finish : () => setOpen(false)}
        title={saved ? "Hotel saved" : "Add hotel"}
        description={
          saved
            ? "The database made this ID. Copy it now if you need it elsewhere."
            : "The Hotel ID is made automatically once the hotel is saved."
        }
        className={SHEET}
      >
        {saved ? (
          <div className="space-y-5">
            <div className="rounded-[18px] border border-[var(--line)] bg-[var(--surface-total)] p-5 text-center">
              <p className="text-[13px] text-[var(--text-muted)]">{saved.name}</p>
              <p className="mt-1 font-mono text-[30px] font-semibold tracking-tight text-[var(--black)]">
                {saved.code}
              </p>
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <p aria-live="polite" className="text-[13px] text-[var(--text-muted)]">
              {copied ? "Copied to the clipboard." : "\u00a0"}
            </p>

            <div className="flex flex-col gap-2.5 min-[621px]:flex-row min-[621px]:justify-end">
              <Button type="button" variant="outline" onClick={copyCode}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? "Copied" : "Copy ID"}
              </Button>
              <Button type="button" variant="outline" onClick={finish}>
                Close
              </Button>
              <Button type="button" onClick={finish}>
                OK
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className={FORM_GRID}>
            {field("name", "Hotel name", {}, true)}
            {field("owner_name", "Owner name")}
            {field("owner_phone", "Owner phone")}
            {field("owner_email", "Owner email", { type: "email" }, true)}
            {field("phone", "Hotel phone")}
            {field("email", "Hotel email", { type: "email" })}
            {field("address_line", "Address", {}, true)}
            {field("city", "City")}
            {field("state", "State")}
            {field("country", "Country")}
            {field("postal_code", "Postal code")}
            {field("onboarded_on", "Joining date", { type: "date" })}
            <div>
              <Label htmlFor="currency" className="mb-1">
                Currency
              </Label>
              <Select id="currency" {...register("currency")}>
                {["USD", "EUR", "GBP", "INR", "AED"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              {errors.currency ? (
                <p className="mt-1 text-[13px] font-semibold text-[var(--red-dark)]">
                  {errors.currency.message}
                </p>
              ) : null}
            </div>
            {field("employee_count", "Employees in the hotel", {
              type: "number",
              min: 0,
              step: 1,
            })}
            {field("minute_app_users", "Employees on the Minute app", {
              type: "number",
              min: 0,
              step: 1,
            })}
            <p className="text-[14px] text-[var(--text-muted)] min-[621px]:col-span-2">
              The second number is how many device IDs this hotel needs. It cannot be more than
              the first.
            </p>
            {field(
              "hourly_rate",
              "Rate for one approved hour",
              { type: "number", step: "0.01", min: "0" },
              true,
            )}
            <p className="text-[14px] text-[var(--text-muted)] min-[621px]:col-span-2">
              The rate applies from the start of this month and can be changed later. An employee
              with an own rate keeps that rate.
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
              Save hotel
            </Button>
          </div>
        </form>
        )}
      </Dialog>
    </>
  );
}
