"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { Order } from "@/lib/types";

export type OrderFields = Record<
  "name" | "phone" | "address" | "product" | "price" | "quantity" | "profit",
  string
>;

export const EMPTY_FIELDS: OrderFields = {
  name: "",
  phone: "",
  address: "",
  product: "",
  price: "",
  quantity: "1",
  profit: "",
};

type Props = { initial: OrderFields; rawText?: string; onCreated: (order: Order) => void };

const NUMBER = { type: "number", inputMode: "decimal", step: "any" } as const;

export function OrderForm({ initial, rawText, onCreated }: Props) {
  const { t, errorText } = useT();
  const id = useId();
  const [fields, setFields] = useState(initial);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setInvalid([]);
    try {
      const order = await send<Order>("/api/orders", {
        name: fields.name,
        phone: fields.phone,
        address: fields.address,
        product: fields.product,
        price: Number(fields.price),
        quantity: Number(fields.quantity) || 1,
        profit: fields.profit === "" ? null : Number(fields.profit),
        raw_text: rawText,
      });
      onCreated(order);
    } catch (error) {
      if (error instanceof ApiError) setInvalid(Object.keys(error.fields));
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function field(name: keyof OrderFields, props: React.ComponentProps<"input"> = {}, hint?: string) {
    const bad = invalid.includes(name);
    const note = bad
      ? t(name === "phone" ? "field.phoneError" : name === "price" ? "field.priceError" : "field.invalid")
      : hint;
    const shared = {
      id: `${id}-${name}`,
      value: fields[name],
      "aria-invalid": bad || undefined,
      "aria-describedby": note ? `${id}-${name}-note` : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setFields({ ...fields, [name]: e.target.value }),
    };
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={shared.id}>{t(`field.${name}`)}</Label>
        {name === "address" ? (
          <Textarea {...shared} maxLength={500} />
        ) : (
          <Input {...shared} {...props} className="h-11" />
        )}
        {note && (
          <p
            id={`${id}-${name}-note`}
            className={bad ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {note}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {field("phone", { type: "tel", required: true, maxLength: 40 })}
        {field("name", { maxLength: 120 })}
      </div>
      {field("address")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("product", { maxLength: 200 })}
        {field("quantity", { ...NUMBER, inputMode: "numeric", min: 1, max: 1000, step: 1 })}
        {field("price", { ...NUMBER, min: 1, required: true })}
        {field("profit", NUMBER, t("field.profitHint"))}
      </div>
      <Button type="submit" className="h-11 text-base" disabled={busy}>
        {busy ? t("common.loading") : t("new.submit")}
      </Button>
    </form>
  );
}
