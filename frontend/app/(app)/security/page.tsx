"use client";

import { useState } from "react";
import { HistoryIcon, KeyRoundIcon, LaptopIcon, LockIcon, MonitorSmartphoneIcon, ShieldCheckIcon, SmartphoneIcon, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Two-step verification, devices and activity log are still preview-only.
// Password change and webhook token rotation call real backend endpoints.
const SESSIONS = [
  { id: 1, device: "Chrome · Linux", place: "Dhaka, BD", when: { en: "Active now", bn: "এখন সক্রিয়" }, current: true, mobile: false },
  { id: 2, device: "Safari · iPhone", place: "Dhaka, BD", when: { en: "2 hours ago", bn: "২ ঘণ্টা আগে" }, current: false, mobile: true },
  { id: 3, device: "Chrome · Windows", place: "Chattogram, BD", when: { en: "3 days ago", bn: "৩ দিন আগে" }, current: false, mobile: false },
];
const ACTIVITY = [
  { id: 1, what: { en: "Signed in", bn: "সাইন ইন" }, ip: "103.12.xx.xx", when: { en: "Today, 10:42", bn: "আজ, ১০:৪২" }, ok: true },
  { id: 2, what: { en: "Wrong password", bn: "ভুল পাসওয়ার্ড" }, ip: "45.77.xx.xx", when: { en: "Yesterday, 23:10", bn: "গতকাল, ২৩:১০" }, ok: false },
  { id: 3, what: { en: "Signed in", bn: "সাইন ইন" }, ip: "103.12.xx.xx", when: { en: "Yesterday, 09:05", bn: "গতকাল, ০৯:০৫" }, ok: true },
];

export default function SecurityPage() {
  const { lang, errorText } = useT();
  const { mutate } = useSWRConfig();
  const tx = (en: string, bn: string) => (lang === "bn" ? bn : en);
  const preview = () => toast.info(tx("Preview only. Nothing was changed.", "এটি প্রিভিউ। কিছু পরিবর্তন হয়নি।"));
  const [twoFa, setTwoFa] = useState(false);
  const [sessions, setSessions] = useState(SESSIONS);
  const [rotate, setRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [tab, setTab] = useState("password");
  const TABS: { id: string; icon: LucideIcon; label: string; preview?: boolean }[] = [
    { id: "password", icon: LockIcon, label: tx("Password", "পাসওয়ার্ড") },
    { id: "token", icon: KeyRoundIcon, label: tx("Webhook token", "ওয়েবহুক টোকেন") },
    { id: "twofa", icon: ShieldCheckIcon, label: tx("Two-step", "টু-স্টেপ"), preview: true },
    { id: "devices", icon: MonitorSmartphoneIcon, label: tx("Devices", "ডিভাইস"), preview: true },
    { id: "activity", icon: HistoryIcon, label: tx("Activity", "অ্যাক্টিভিটি"), preview: true },
  ];
  const [pw, setPw] = useState({ cur: "", next: "", again: "" });
  const mismatch = pw.again !== "" && pw.next !== pw.again;
  const short = pw.next !== "" && pw.next.length < 8;
  const ready = pw.cur !== "" && pw.next.length >= 8 && pw.next === pw.again;

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPw(true);
    setPwError(null);
    try {
      await send("/api/auth/password", { current_password: pw.cur, new_password: pw.next });
      setPw({ cur: "", next: "", again: "" });
      toast.success(tx("Password updated.", "পাসওয়ার্ড বদলানো হয়েছে।"));
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_credentials") {
        setPwError(tx("Current password is wrong.", "বর্তমান পাসওয়ার্ড ঠিক নেই।"));
      } else if (error instanceof ApiError && error.fields.new_password?.length) {
        setPwError(error.fields.new_password.join(" "));
      } else {
        toast.error(errorText(error));
      }
    } finally {
      setSavingPw(false);
    }
  }

  async function rotateToken() {
    setRotating(true);
    try {
      await send<{ webhook_token: string }>("/api/seller/webhook/rotate");
      await mutate("/api/seller/settings");
      setRotate(false);
      toast.success(tx("New webhook token created. Update your store URL.", "নতুন ওয়েবহুক টোকেন তৈরি হয়েছে। স্টোরের URL আপডেট করুন।"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setRotating(false);
    }
  }

  const isPreviewTab = TABS.find((x) => x.id === tab)?.preview;

  return (
    <div className="flex flex-col gap-8 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <PageHeader
        title={tx("Security", "নিরাপত্তা")}
        description={tx("Protect your account and the webhook that feeds it orders.", "আপনার অ্যাকাউন্ট এবং অর্ডার আসার ওয়েবহুক সুরক্ষিত রাখুন।")}
        actions={isPreviewTab ? <Badge variant="secondary">{tx("Preview", "প্রিভিউ")}</Badge> : undefined}
      />

      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,44rem)]">
        <nav aria-label={tx("Security sections", "নিরাপত্তার অংশ")} className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {TABS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-current={tab === x.id ? "true" : undefined}
              onClick={() => setTab(x.id)}
              className={cn("flex h-11 shrink-0 items-center gap-2.5 rounded-xl px-3.5 text-sm text-muted-foreground transition-all hover:bg-muted/70 hover:text-foreground", tab === x.id && "bg-gradient-to-r from-primary/15 to-primary/5 font-medium text-foreground shadow-sm ring-1 ring-primary/25")}
            >
              <x.icon aria-hidden className="size-4" />
              {x.label}
              {x.preview && (
                <Badge variant="outline" className="ml-auto text-[10px] font-normal">
                  {tx("Preview", "প্রিভিউ")}
                </Badge>
              )}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
      <Section id="password" tab={tab} title={tx("Password", "পাসওয়ার্ড")} text={tx("Use at least 8 characters you don’t use anywhere else.", "কমপক্ষে ৮ অক্ষরের, অন্য কোথাও ব্যবহার করেননি এমন পাসওয়ার্ড দিন।")}>
        <form className="flex flex-col gap-4" onSubmit={updatePassword}>
          <Field id="pw-cur" label={tx("Current password", "বর্তমান পাসওয়ার্ড")} value={pw.cur} onChange={(cur) => { setPw({ ...pw, cur }); setPwError(null); }} auto="current-password" />
          <Field id="pw-new" label={tx("New password", "নতুন পাসওয়ার্ড")} value={pw.next} onChange={(next) => { setPw({ ...pw, next }); setPwError(null); }} auto="new-password" error={short ? tx("At least 8 characters.", "কমপক্ষে ৮ অক্ষর দিন।") : pwError ?? undefined} />
          <Field id="pw-again" label={tx("Repeat new password", "নতুন পাসওয়ার্ড আবার")} value={pw.again} onChange={(again) => setPw({ ...pw, again })} auto="new-password" error={mismatch ? tx("Passwords don’t match.", "পাসওয়ার্ড মিলছে না।") : undefined} />
          <div>
            <Button type="submit" className="h-11" loading={savingPw} disabled={!ready}>{tx("Update password", "পাসওয়ার্ড বদলান")}</Button>
          </div>
        </form>
      </Section>

      <Section id="twofa" tab={tab} title={tx("Two-step verification", "টু-স্টেপ ভেরিফিকেশন")} text={tx("Ask for a code from your phone each time you sign in.", "প্রতিবার সাইন ইনে ফোনের কোড চাইবে।")}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <ShieldCheckIcon aria-hidden className={cn("size-5 shrink-0", twoFa ? "text-primary" : "text-muted-foreground")} />
            <p className="text-sm">{twoFa ? tx("On. Your account asks for a code.", "চালু। কোড চাওয়া হবে।") : tx("Off. Only a password is needed.", "বন্ধ। শুধু পাসওয়ার্ড লাগে।")}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={twoFa}
            aria-label={tx("Two-step verification", "টু-স্টেপ ভেরিফিকেশন")}
            onClick={() => {
              setTwoFa(!twoFa);
              preview();
            }}
            className={cn("relative h-7 w-12 shrink-0 rounded-full shadow-inner transition-colors", twoFa ? "bg-primary" : "bg-muted-foreground/30")}
          >
            <span className={cn("absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow-md transition-transform", twoFa && "translate-x-5")} />
          </button>
        </div>
      </Section>

      <Section id="devices" tab={tab} title={tx("Signed-in devices", "সাইন-ইন করা ডিভাইস")} text={tx("Sign out any device you don’t recognise.", "চেনেন না এমন ডিভাইস সাইন আউট করুন।")}>
        <ul className="divide-y">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-3 transition-colors first:pt-3 last:pb-3 hover:bg-muted/40">
              {s.mobile ? <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"><SmartphoneIcon aria-hidden className="size-5" /></span> : <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"><LaptopIcon aria-hidden className="size-5" /></span>}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{s.device}{s.current && <Badge className="ml-2" variant="outline">{tx("This device", "এই ডিভাইস")}</Badge>}</p>
                <p className="text-sm text-muted-foreground">{s.place} · {s.when[lang]}</p>
              </div>
              {!s.current && (
                <Button variant="outline" className="h-11" onClick={() => { setSessions(sessions.filter((x) => x.id !== s.id)); preview(); }}>
                  {tx("Sign out", "সাইন আউট")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="token" tab={tab} title={tx("Webhook token", "ওয়েবহুক টোকেন")} text={tx("If your webhook URL leaked, make a new one. The old URL stops working at once.", "ওয়েবহুক URL ফাঁস হলে নতুন বানান। পুরনো URL সাথে সাথে বন্ধ হবে।")}>
        <Button variant="outline" className="h-11 gap-2" onClick={() => setRotate(true)}>
          <KeyRoundIcon aria-hidden />
          {tx("Generate new token", "নতুন টোকেন বানান")}
        </Button>
      </Section>

      <Section id="activity" tab={tab} title={tx("Recent sign-in activity", "সাম্প্রতিক সাইন-ইন")} text={tx("Failed attempts are rate-limited automatically.", "ব্যর্থ চেষ্টা নিজে থেকেই সীমিত হয়।")}>
        <ul className="divide-y">
          {ACTIVITY.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors first:pt-3 last:pb-3 hover:bg-muted/40">
              <div className="min-w-0">
                <p className="text-sm font-medium">{a.what[lang]}</p>
                <p className="num text-sm text-muted-foreground">{a.ip} · {a.when[lang]}</p>
              </div>
              <Badge variant={a.ok ? "outline" : "destructive"}>{a.ok ? tx("Success", "সফল") : tx("Failed", "ব্যর্থ")}</Badge>
            </li>
          ))}
        </ul>
      </Section>

        </div>
      </div>

      <Dialog open={rotate} onOpenChange={setRotate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tx("Generate a new webhook token?", "নতুন ওয়েবহুক টোকেন বানাবেন?")}</DialogTitle>
            <DialogDescription>
              {tx("Your store and automations keep sending orders to the old URL until you update them. Those orders will be rejected.", "আপনার স্টোর ও অটোমেশন পুরনো URL-এ পাঠাতে থাকবে যতক্ষণ না বদলান। সেই অর্ডার গ্রহণ হবে না।")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" disabled={rotating} onClick={() => setRotate(false)}>{tx("Cancel", "বাতিল")}</Button>
            <Button className="h-11" loading={rotating} onClick={rotateToken}>{tx("Generate", "বানান")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Section({ id, tab, title, text, children }: { id: string; tab: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card id={`sec-${id}`} hidden={tab !== id} className="rounded-2xl shadow-sm ring-1 ring-border/60">
      <CardContent className="flex flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function Field({ id, label, value, onChange, auto, error }: { id: string; label: string; value: string; onChange: (v: string) => void; auto: string; error?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="password" autoComplete={auto} className="h-11" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
      {error && <p id={`${id}-err`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
