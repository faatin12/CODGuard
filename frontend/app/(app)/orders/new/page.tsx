"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  EMPTY_FIELDS,
  OrderForm,
  type OrderFields,
} from "@/components/order-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, send } from "@/lib/api";
import { loadDraft, saveDraft } from "@/lib/draft";
import { useT } from "@/lib/i18n";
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
    saveDraft("paste", null); // edited fields belonged to the old extraction
  }

  useEffect(() => {
    const saved = loadDraft<{ chat: string; result: Extracted | null }>("chat");
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is client-only
      setChat(saved.chat);
      setResult(saved.result);
    }
  }, []);
  useEffect(() => {
    saveDraft("chat", chat ? { chat, result } : null);
  }, [chat, result]);

  async function extract() {
    setReading(true);
    try {
      setResult(
        await send<Extracted>("/api/orders/extract", { text: chat.trim() }),
      );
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
        <TabsList className="h-11! p-0">
          <TabsTrigger value="paste" className="h-full! px-3">
            {t("new.paste")}
          </TabsTrigger>
          <TabsTrigger value="form" className="h-full! px-3">
            {t("new.form")}
          </TabsTrigger>
          <TabsTrigger value="csv" className="h-full! px-3">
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
                <span className="text-muted-foreground">
                  {t("new.samples")}
                </span>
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
              <Button
                className="mt-2 h-11 text-base"
                disabled={reading || !chat.trim()}
                onClick={extract}
              >
                {reading ? t("common.loading") : t("new.extract")}
              </Button>
            )}
          </div>
          {result && (
            <section className="flex flex-col gap-4 border-t pt-5">
              <h2 className="text-lg font-semibold">{t("new.check")}</h2>
              <ExtractNotes result={result} />
              <OrderForm
                draftKey="paste"
                initial={toFields(result)}
                rawText={chat.trim()}
                onCreated={created}
              />
            </section>
          )}
        </TabsContent>

        <TabsContent value="csv">
          <CsvUpload />
        </TabsContent>

        <TabsContent value="form">
          <OrderForm
            key={formKey}
            draftKey="form"
            initial={EMPTY_FIELDS}
            onCreated={created}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CsvUpload() {
  const { t, errorText } = useT();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ row: number; msg: string }[]>([]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const csrf =
        document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ?? "";
      const res = await fetch("/api/orders/import", {
        method: "POST",
        body,
        headers: { "X-CSRFToken": csrf },
        credentials: "same-origin",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json)
        throw new ApiError(res.status, json?.error ?? "server");
      toast.success(t("new.csvDone", { n: json.created }));
      setErrors(json.errors);
      if (json.errors.length === 0) router.push("/orders?review=1");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} className="flex flex-col gap-3">
      <Label htmlFor="csv">{t("new.csvFile")}</Label>
      <p className="text-muted-foreground">{t("new.csvHint")}</p>
      <input
        id="csv"
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <Button type="submit" className="h-11 text-base" disabled={busy || !file}>
        {busy ? t("common.loading") : t("new.csvUpload")}
      </Button>
      {errors.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-amber-950">
          {errors.map((er) => (
            <li key={er.row}>
              {t("new.csvRow", { row: er.row, msg: er.msg })}
            </li>
          ))}
        </ul>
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
    notes.push(
      t("new.missing", {
        fields: result.missing.map((name) => t(`field.${name}`)).join(", "),
      }),
    );
  }
  if (result.fields.address && result.address_quality.weak)
    notes.push(t("new.weakAddress"));
  if (result.other_phones.length > 0)
    notes.push(
      t("new.otherPhones", { phones: result.other_phones.join(", ") }),
    );
  if (notes.length === 0) return null;
  return (
    <ul
      role="status"
      className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-amber-950"
    >
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
