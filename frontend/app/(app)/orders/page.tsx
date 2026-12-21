"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRightIcon, FileSpreadsheetIcon, FilterXIcon, InboxIcon, PlusIcon, SearchXIcon, UploadCloudIcon } from "lucide-react";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { LoadError } from "@/components/load-error";
import { PageHeader } from "@/components/page-header";
import { PAGE_SIZES, PaginationBar } from "@/components/pagination-bar";
import { RiskBadge } from "@/components/risk-badge";
import { ChatButton } from "@/components/chat-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { get, send } from "@/lib/api";
import { dateTime, taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Order, Page } from "@/lib/types";

type Filter = "all" | "review";
const STATUSES = ["assessed", "calling", "awaiting_advance", "shipped", "delivered", "returned", "cancelled"] as const;
const ACTIONS = ["ship", "call", "advance"] as const;
const ANY = "any";

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const { t } = useT();
  // Filters live in the query string so back/forward and shared links restore them.
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const filter: Filter = params.get("review") === "1" ? "review" : "all";
  const status = params.get("status") ?? "";
  const recommended = params.get("recommended") ?? "";
  const overridden = params.get("overridden") === "1";
  const page = Number(params.get("page")) || 1;
  const sizeParam = Number(params.get("page_size"));
  const pageSize = (PAGE_SIZES as readonly number[]).includes(sizeParam) ? sizeParam : 50;
  const filtered = Boolean(status || recommended || overridden || filter === "review");

  // Any filter change goes back to page 1; paging itself keeps the page.
  function setParams(changes: Record<string, string>, keepPage = false) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ ...(keepPage ? {} : { page: "" }), ...changes })) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${path}?${next}`);
  }
  const { data, error, isLoading, mutate } = useSWR<Page<Order>>(
    `/api/orders?page=${page}&page_size=${pageSize}${filter === "review" ? "&review=1" : ""}${overridden ? "&overridden=1" : ""}${status ? `&status=${status}` : ""}${recommended ? `&recommended=${recommended}` : ""}`,
    get,
  );

  const statusItems = [{ value: ANY, label: t("orders.anyStatus") }, ...STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))];
  const actionItems = [{ value: ANY, label: t("orders.anyAction") }, ...ACTIONS.map((a) => ({ value: a, label: t(`action.${a}`) }))];

  return (
    <div className="flex flex-col gap-6 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {t("orders.title")}
            {data && (
              <span className="num text-base font-normal text-muted-foreground">{data.count}</span>
            )}
          </span>
        }
        description={t("orders.subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <OutcomesCsvDialog />
            <Link href="/orders/new" className={buttonVariants({ className: "h-11 gap-1.5 px-4" })}>
              <PlusIcon aria-hidden />
              {t("nav.new")}
            </Link>
          </div>
        }
      />

      <Card className="flex-row flex-wrap items-center gap-3 rounded-2xl bg-card/80 p-3 shadow-sm ring-1 ring-border/60 backdrop-blur">
        <Tabs value={filter} onValueChange={(value) => setParams({ review: value === "review" ? "1" : "" })}>
          <TabsList className="h-11! rounded-xl bg-muted/60 p-1">
            <TabsTrigger value="all" className="h-full! rounded-lg px-5 data-[state=active]:shadow-sm">
              {t("orders.all")}
            </TabsTrigger>
            <TabsTrigger value="review" className="h-full! rounded-lg px-5 data-[state=active]:shadow-sm">
              {t("orders.review")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Select
            items={statusItems}
            value={status || ANY}
            onValueChange={(v) => setParams({ status: v === ANY ? "" : (v as string) })}
          >
            <SelectTrigger aria-label={t("orders.status")} className="h-11 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusItems.map((i) => (
                <SelectItem key={i.value} value={i.value} className="min-h-10">
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            items={actionItems}
            value={recommended || ANY}
            onValueChange={(v) => setParams({ recommended: v === ANY ? "" : (v as string) })}
          >
            <SelectTrigger aria-label={t("orders.action")} className="h-11 w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {actionItems.map((i) => (
                <SelectItem key={i.value} value={i.value} className="min-h-10">
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {overridden && <Badge variant="secondary">{t("orders.overridden")}</Badge>}
          {filtered && (
            <Button variant="ghost" className="h-11 gap-1.5" onClick={() => router.replace(path)}>
              <FilterXIcon aria-hidden />
              {t("orders.clear")}
            </Button>
          )}
        </div>
      </Card>

      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {isLoading && <ListSkeleton />}
      {data?.count === 0 && (
        <Empty className="rounded-2xl border bg-gradient-to-b from-card to-muted/30 py-16 shadow-sm">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="size-14 rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20 [&_svg]:size-6">
              {filtered ? <SearchXIcon aria-hidden /> : <InboxIcon aria-hidden />}
            </EmptyMedia>
            <EmptyTitle className="text-lg">{t(filtered ? "orders.noResults" : "orders.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t(filter === "review" && !status && !recommended ? "orders.reviewEmpty" : filtered ? "orders.noResultsText" : "orders.empty")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {filtered ? (
              <Button variant="outline" className="h-11" onClick={() => router.replace(path)}>
                {t("orders.clear")}
              </Button>
            ) : (
              <Link href="/orders/new" className={buttonVariants({ className: "h-11 gap-1.5 px-5" })}>
                <PlusIcon aria-hidden />
                {t("orders.addFirst")}
              </Link>
            )}
          </EmptyContent>
        </Empty>
      )}
      {data && data.count > 0 && <OrdersTable orders={data.results} onChange={() => mutate()} />}
      {data && (
        <PaginationBar
          page={page}
          pageSize={pageSize}
          count={data.count}
          onPage={(p) => setParams({ page: String(p) }, true)}
          onPageSize={(n) => setParams({ page_size: n === 50 ? "" : String(n) })}
        />
      )}
    </div>
  );
}

function ListSkeleton() {
  const { t } = useT();
  return (
    <div role="status" aria-label={t("common.loading")}>
      <Card className="hidden gap-0 rounded-2xl p-0 md:flex">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b px-4 py-4 last:border-0">
            <Skeleton className="size-9 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
        ))}
      </Card>
      <div className="flex flex-col gap-3 md:hidden">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
    </div>
  );
}

function statusLabel(order: Order, t: ReturnType<typeof useT>["t"]) {
  return order.status === "assessed" && order.final_action === "call" ? t("status.call") : undefined;
}

function OrdersTable({ orders, onChange }: { orders: Order[]; onChange: () => void }) {
  const filters = useSearchParams().toString(); // the open order links back to the same page and filters
  const href = (id: number) => `/orders/${id}${filters && `?${filters}`}`;
  const { t, lang } = useT();
  const router = useRouter();
  return (
    <>
      <Card className="hidden gap-0 overflow-hidden rounded-2xl p-0 shadow-md ring-1 ring-border/60 md:flex">
        <Table>
          <TableHeader>
            <TableRow className="bg-gradient-to-r from-muted/70 to-muted/30 text-xs uppercase tracking-wider hover:bg-muted/50">
              <TableHead className="h-11 pl-4">{t("orders.col.customer")}</TableHead>
              <TableHead>{t("field.phone")}</TableHead>
              <TableHead className="text-right">{t("order.price")}</TableHead>
              <TableHead>{t("orders.col.risk")}</TableHead>
              <TableHead>{t("orders.col.action")}</TableHead>
              <TableHead>{t("orders.status")}</TableHead>
              <TableHead className="text-right">{t("order.created")}</TableHead>
              <TableHead className="pr-4"><span className="sr-only">{t("chat.start")}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => {
              const a = order.assessment;
              return (
                <TableRow key={order.id} className="group cursor-pointer transition-colors hover:bg-primary/5" onClick={() => router.push(href(order.id))}>
                  <TableCell className="pl-4">
                    <Link
                      href={href(order.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="flex min-h-11 items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary/25 to-primary/5 text-sm font-semibold text-primary ring-1 ring-primary/20 transition-transform group-hover:scale-105">
                        {(order.buyer.name || "?").trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-56 truncate font-semibold">{order.buyer.name || t("orders.unnamed")}</span>
                        <span className="block max-w-56 truncate text-xs text-muted-foreground">
                          <span className="num">#{order.id}</span>
                          {[order.product, order.district].filter(Boolean).map((x) => ` · ${x}`)}
                        </span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="num text-muted-foreground">{order.buyer.phone_masked}</TableCell>
                  <TableCell className="num text-right font-semibold">{taka(order.price)}</TableCell>
                  <TableCell>{a ? <RiskBadge level={a.risk_level} p={a.p_return} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell>{a ? <span className="font-medium">{t(`option.${a.recommended}`)}</span> : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell>
                    <StatusBadge status={order.status} label={statusLabel(order, t)} />
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">{dateTime(order.created_at, lang)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {(order.status === "assessed" || order.status === "calling") && (
                      // The row opens the order on click; the dialog is a child here, so its clicks must stop too.
                      <span onClick={(e) => e.stopPropagation()}>
                        <ChatButton order={order} onChange={onChange} className="h-8 px-3 text-xs" />
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <ul className="flex flex-col gap-3 md:hidden">
        {orders.map((order) => {
          const a = order.assessment;
          return (
            <li key={order.id}>
              <Link
                href={href(order.id)}
                className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm outline-none ring-1 ring-border/60 transition-all hover:-translate-y-0.5 hover:shadow-md hover:ring-primary/30 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{order.buyer.name || t("orders.unnamed")}</span>
                    <span className="num block truncate text-xs text-muted-foreground">
                      #{order.id} · {order.buyer.phone_masked}
                    </span>
                  </span>
                  <span className="num font-semibold">{taka(order.price)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {a && <RiskBadge level={a.risk_level} p={a.p_return} />}
                  <StatusBadge status={order.status} label={statusLabel(order, t)} />
                  {a && order.status === "assessed" && a.final_action === null && (
                    <span className="text-sm font-medium">{t(`action.${a.recommended}`)}</span>
                  )}
                  <ChevronRightIcon aria-hidden className="ml-auto size-4 text-muted-foreground" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

type OutcomesResult = { updated: number; errors: { row: number; msg: string }[] };

function OutcomesCsvDialog() {
  const { t, errorText } = useT();
  const { mutate } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OutcomesResult | null>(null);
  const [inputKey, setInputKey] = useState(0);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const next = await send<OutcomesResult>("/api/orders/outcomes/import", body);
      mutate((key) => typeof key === "string" && (key.startsWith("/api/orders") || key.startsWith("/api/reports/")));
      setFile(null);
      setInputKey((k) => k + 1);
      if (next.updated > 0 && next.errors.length === 0) {
        toast.success(t("orders.outcomesDone", { n: next.updated }));
        setOpen(false);
      } else {
        setResult(next);
      }
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger render={<Button variant="outline" className="h-11 gap-1.5" />}>
        <FileSpreadsheetIcon aria-hidden />
        {t("orders.outcomesImport")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("orders.outcomesImport")}</DialogTitle>
          <DialogDescription>{t("orders.outcomesHint")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={upload} className="flex flex-col gap-4">
          <Label
            htmlFor="outcomes-csv"
            className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-muted/30 p-4 text-center hover:bg-muted/50"
          >
            <UploadCloudIcon aria-hidden className="size-6 text-muted-foreground" />
            <span className="font-medium">{file ? file.name : t("new.csvDrop")}</span>
            <input
              key={inputKey}
              id="outcomes-csv"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Label>
          <Button type="submit" className="h-11" loading={busy} disabled={!file}>
            {t("orders.outcomesUpload")}
          </Button>
          {result && (
            <Alert role="status" className="border-warning/50 bg-warning/15 text-foreground">
              <AlertDescription className="flex flex-col gap-1 text-foreground">
                <p className="font-medium">{t("orders.outcomesDone", { n: result.updated })}</p>
                {result.errors.length === 0 ? (
                  <p>{t("orders.outcomesEmpty")}</p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {result.errors.map((er) => (
                      <li key={er.row}>{t("orders.outcomesRow", { row: er.row, msg: er.msg })}</li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
