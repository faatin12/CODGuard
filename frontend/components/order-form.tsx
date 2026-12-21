"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ShieldCheckIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, get, send } from "@/lib/api";
import { loadDraft, saveDraft } from "@/lib/draft";
import { useT } from "@/lib/i18n";
import type { DuplicateRef, Order } from "@/lib/types";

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

type Props = {
  initial: OrderFields;
  draftKey: string;
  rawText?: string;
  duplicateOf?: DuplicateRef | null;
  onCreated: (order: Order) => void;
};

const NUMBER = { type: "number", inputMode: "decimal", step: "any" } as const;

export function OrderForm({ initial, draftKey, rawText, duplicateOf, onCreated }: Props) {
  const { t, errorText } = useT();
  const id = useId();
  const [fields, setFields] = useState(initial);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [liveDup, setLiveDup] = useState<DuplicateRef | null>(null);

  // Load first, then save: the load effect must run before the first save overwrites the draft.
  useEffect(() => {
    const saved = loadDraft<OrderFields>(draftKey);
    // sessionStorage does not exist during server rendering, so the draft can only be read here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setFields(saved);
  }, [draftKey]);
  useEffect(() => {
    saveDraft(
      draftKey,
      JSON.stringify(fields) === JSON.stringify(initial) ? null : fields,
    );
  }, [draftKey, fields, initial]);

  // On the manual Form tab (no extraction result), check the server for an open order on this phone.
  useEffect(() => {
    if (duplicateOf !== undefined) return;
    const digits = fields.phone
      .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
      .replace(/\D/g, "");
    if (digits.length < 10) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiveDup(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await get<{ duplicate_of: DuplicateRef | null }>(
          `/api/orders/duplicate?phone=${encodeURIComponent(fields.phone)}`,
        );
        if (!cancelled) setLiveDup(res.duplicate_of);
      } catch {
        if (!cancelled) setLiveDup(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [duplicateOf, fields.phone]);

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
      saveDraft(draftKey, null);
      onCreated(order);
    } catch (error) {
      if (error instanceof ApiError) setInvalid(Object.keys(error.fields));
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function field(
    name: keyof OrderFields,
    props: React.ComponentProps<"input"> = {},
    hint?: string,
  ) {
    const bad = invalid.includes(name);
    const note = bad
      ? t(
          name === "phone"
            ? "field.phoneError"
            : name === "price"
              ? "field.priceError"
              : "field.invalid",
        )
      : hint;
    const shared = {
      id: `${id}-${name}`,
      value: fields[name],
      "aria-invalid": bad || undefined,
      "aria-describedby": note ? `${id}-${name}-note` : undefined,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setFields({ ...fields, [name]: e.target.value }),
    };
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={shared.id}>{t(`field.${name}`)}</Label>
        {name === "address" ? (
          <Textarea {...shared} maxLength={500} className="min-h-24" />
        ) : (
          <Input {...shared} {...props} className={`h-11 ${name === "phone" || name === "price" || name === "quantity" || name === "profit" ? "num" : ""}`} />
        )}
        {note && (
          <p
            id={`${id}-${name}-note`}
            className={
              bad ? "text-sm text-destructive" : "text-sm text-muted-foreground"
            }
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
      <DuplicateWarning duplicate={duplicateOf !== undefined ? duplicateOf : liveDup} />
      <div className="grid gap-4 sm:grid-cols-2">
        {field("phone", { type: "tel", required: true, maxLength: 40 })}
        {field("name", { maxLength: 120 })}
      </div>
      {field("address")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("product", { maxLength: 200 })}
        {field("quantity", {
          ...NUMBER,
          inputMode: "numeric",
          min: 1,
          max: 1000,
          step: 1,
        })}
        {field("price", { ...NUMBER, min: 1, required: true })}
        {field("profit", NUMBER, t("field.profitHint"))}
      </div>
      <Button type="submit" className="h-11 gap-2 text-base" loading={busy}>
        {!busy && <ShieldCheckIcon aria-hidden />}
        {t("new.submit")}
      </Button>
    </form>
  );
}

function DuplicateWarning({ duplicate }: { duplicate: DuplicateRef | null }) {
  const { t } = useT();
  if (!duplicate) return null;
  return (
    <Alert className="border-warning/50 bg-warning/15 text-foreground">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle>{t("dup.title")}</AlertTitle>
      <AlertDescription className="text-foreground/80">
        {t("dup.text", { id: duplicate.id, status: t(`status.${duplicate.status}`) })}{" "}
        <Link href={`/orders/${duplicate.id}`} className="font-medium underline">
          {t("dup.open")}
        </Link>
      </AlertDescription>
    </Alert>
  );
}
