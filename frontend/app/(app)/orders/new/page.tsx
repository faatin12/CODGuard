"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { EMPTY_FIELDS, OrderForm, type OrderFields } from "@/components/order-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { send } from "@/lib/api";
import { useT, type MessageKey } from "@/lib/i18n";
import { SAMPLES } from "@/lib/samples";
import type { Extracted, Order } from "@/lib/types";

const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";

export default function NewOrderPage() {
  const { t, errorText } = useT();
  const router = useRouter();
  const [chat, setChat] = useState("");
  const [result, setResult] = useState<Extracted | null>(null);
  const [reading, setReading] = useState(false);
  const [formKey, setFormKey] = useState(0);

  // Editing the chat drops the old result, so the fields always belong to the text above them.
  function changeChat(text: string) {
    setChat(text);
    setResult(null);
  }

  async function extract() {
    setReading(true);
    try {
      setResult(await send<Extracted>("/api/orders/extract", { text: chat.trim() }));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setReading(false);
    }
  }

  function created(order: Order) {
    // Next.js keeps this page alive after navigation, so clear it for the next order.
    changeChat("");
    setFormKey((key) => key + 1);
    router.push(`/orders/${order.id}`);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("new.title")}</h1>
      <Tabs defaultValue="paste" className="gap-5">
        <TabsList className="h-11!">
          <TabsTrigger value="paste" className="px-3">
            {t("new.paste")}
          </TabsTrigger>
          <TabsTrigger value="form" className="px-3">
            {t("new.form")}
          </TabsTrigger>
          <TabsTrigger value="csv" className="px-3">
            {t("new.csv")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="paste" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor="chat">{t("new.chat")}</Label>
            <p id="chat-hint" className="text-muted-foreground">
              {t("new.chatHint")}
            </p>
            <Textarea
              id="chat"
              aria-describedby="chat-hint"
              maxLength={10000}
              readOnly={reading}
              className="max-h-80 min-h-36"
              value={chat}
              onChange={(e) => changeChat(e.target.value)}
            />
            {DEMO && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">{t("new.samples")}</span>
                {(["A", "B", "C"] as const).map((key) => (
                  <Button
                    key={key}
                    variant="outline"
                    className="h-11 min-w-11"
                    disabled={reading}
                    aria-label={t("new.sample", { key })}
                    onClick={() => changeChat(SAMPLES[key])}
                  >
                    {key}
                  </Button>
                ))}
              </div>
            )}
            {!result && (
              <Button className="mt-2 h-11 text-base" disabled={reading || !chat.trim()} onClick={extract}>
                {reading ? t("common.loading") : t("new.extract")}
              </Button>
            )}
          </div>
          {result && (
            <section className="flex flex-col gap-4 border-t pt-5">
              <h2 className="text-lg font-semibold">{t("new.check")}</h2>
              <ExtractNotes result={result} />
              <OrderForm initial={toFields(result)} rawText={chat.trim()} onCreated={created} />
            </section>
          )}
        </TabsContent>

        <TabsContent value="csv">
          <CsvUpload />
        </TabsContent>

        <TabsContent value="form">
          <OrderForm key={formKey} initial={EMPTY_FIELDS} onCreated={created} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

type CsvResult = { created: number; errors: { row: number; msg: string }[] };

function CsvUpload() {
  const { t, errorText } = useT();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CsvResult | null>(null);
  const [inputKey, setInputKey] = useState(0);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const next = await send<CsvResult>("/api/orders/import", body);
      mutate((key) => typeof key === "string" && key.startsWith("/api/orders?"));
      // Drop the file, so the same orders are not created twice by a second press.
      setFile(null);
      setInputKey((key) => key + 1);
      if (next.created > 0 && next.errors.length === 0) {
        toast.success(t("new.csvDone", { n: next.created }));
        router.push("/orders");
      } else {
        setResult(next); // stays on screen while the seller fixes the file
      }
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  // Validation errors arrive as JSON, {field: [messages]}. Name the fields instead of showing that.
  function rowText(msg: string) {
    try {
      return Object.keys(JSON.parse(msg))
        .map((name) => {
          if (name === "phone") return t("field.phoneError");
          if (name === "price") return t("field.priceError");
          return `${t(`field.${name}` as MessageKey)}: ${t("field.invalid")}`;
        })
        .join(" · ");
    } catch {
      return t("field.invalid");
    }
  }

  return (
    <form onSubmit={upload} className="flex flex-col gap-3">
      <Label htmlFor="csv">{t("new.csvFile")}</Label>
      <p id="csv-hint" className="text-muted-foreground">
        {t("new.csvHint")}
      </p>
      <input
        key={inputKey}
        id="csv"
        type="file"
        accept=".csv,text/csv"
        aria-describedby="csv-hint"
        className="max-w-full rounded-md border p-2.5 text-sm"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <Button type="submit" className="h-11 text-base" disabled={busy || !file}>
        {busy ? t("common.loading") : t("new.csvUpload")}
      </Button>
      {result && (
        <div role="status" className="flex flex-col gap-2">
          <p className="font-medium">{t("new.csvDone", { n: result.created })}</p>
          {result.errors.length === 0 ? (
            <p>{t("new.csvEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-amber-950">
              {result.errors.map((er) => (
                <li key={er.row}>{t("new.csvRow", { row: er.row, msg: rowText(er.msg) })}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

function toFields({ fields }: Extracted): OrderFields {
  return {
    ...EMPTY_FIELDS,
    name: fields.name,
    phone: fields.phone,
    address: fields.address,
    product: fields.product,
    price: fields.price === null ? "" : String(fields.price),
    quantity: String(fields.quantity),
  };
}

function ExtractNotes({ result }: { result: Extracted }) {
  const { t } = useT();
  const notes: string[] = [];
  if (result.missing.length > 0) {
    notes.push(t("new.missing", { fields: result.missing.map((name) => t(`field.${name}`)).join(", ") }));
  }
  if (result.fields.address && result.address_quality.weak) notes.push(t("new.weakAddress"));
  if (result.other_phones.length > 0) notes.push(t("new.otherPhones", { phones: result.other_phones.join(", ") }));
  if (notes.length === 0) return null;
  return (
    <ul role="status" className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-amber-950">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
