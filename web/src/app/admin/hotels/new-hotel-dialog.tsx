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
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { monthStart } from "@/lib/format";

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
  owner_name: z.string().min(1, "Enter the owner's name."),
  owner_phone: z.string().optional(),
  owner_email: z.string().email("Enter a valid email address.").optional().or(z.literal("")),
  hourly_rate: z.coerce
    .number({ message: "Enter the hourly rate." })
    .min(0, "The rate cannot be negative."),
});

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

export function NewHotelDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      onboarded_on: new Date().toISOString().slice(0, 10),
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
    setOpen(false);
    onCreated();
  }

  function field(name: keyof Values, label: string, props: React.ComponentProps<"input"> = {}) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={name}>{label}</Label>
        <Input id={name} aria-invalid={!!errors[name]} {...register(name)} {...props} />
        {errors[name] ? (
          <p className="text-xs text-[var(--destructive)]">{String(errors[name]?.message)}</p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Add hotel</Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add a hotel"
        description="The Hotel ID is created automatically once the hotel is saved."
        className="w-[min(44rem,calc(100vw-2rem))]"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            {field("name", "Hotel name")}
            {field("phone", "Phone")}
            {field("email", "Email", { type: "email" })}
            {field("onboarded_on", "Joining date", { type: "date" })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {field("address_line", "Address")}
            {field("city", "City")}
            {field("state", "State")}
            {field("country", "Country")}
            {field("postal_code", "Postal code")}
            <div className="space-y-1.5">
              <Label htmlFor="currency">Currency</Label>
              <Select id="currency" {...register("currency")}>
                {["USD", "EUR", "GBP", "INR", "AED"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <fieldset className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Owner</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("owner_name", "Owner name")}
              {field("owner_phone", "Owner phone")}
              {field("owner_email", "Owner email", { type: "email" })}
            </div>
          </fieldset>

          <fieldset className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Hourly rate</legend>
            <p className="text-sm text-[var(--muted-foreground)]">
              What the CRM pays this hotel for one approved hour. It applies from the start of
              this month and can be changed later.
            </p>
            {field("hourly_rate", "Rate for one approved hour", {
              type: "number",
              step: "0.01",
              min: "0",
            })}
          </fieldset>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save hotel
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
