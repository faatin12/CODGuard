"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EyeIcon, EyeOffIcon, LockIcon, MailIcon, StoreIcon, TriangleAlertIcon } from "lucide-react";
import { AuthBrandPanel } from "@/components/auth-brand-panel";
import { LangToggle } from "@/components/lang-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** 0 to 3: length, plus a letter-and-digit mix, plus a long password. Only a hint; the server decides. */
function strength(p: string) {
  if (!p) return 0;
  let score = p.length >= 8 ? 1 : 0;
  if (/[A-Za-z]/.test(p) && /\d/.test(p)) score += 1;
  if (p.length >= 12) score += 1;
  return Math.max(score, 1);
}

export default function SignupPage() {
  const { t, errorText } = useT();
  const router = useRouter();
  const [shop, setShop] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const score = strength(password);
  const mismatch = confirm !== "" && confirm !== password;
  const fields = error instanceof ApiError ? error.fields : {};
  const emailTaken = error instanceof ApiError && error.code === "email_taken";
  // Anything that is not tied to one input goes into the alert at the bottom.
  const general = error !== null && !emailTaken && Object.keys(fields).length === 0;
  const fieldError = (name: string) => (fields[name]?.[0] ? fields[name][0] : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await send("/api/auth/register", { shop_name: shop.trim(), email, password });
      router.replace("/orders/new");
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  function note(id: string, text: string | null) {
    return text ? (
      <p id={id} role="alert" className="text-sm text-destructive">
        {text}
      </p>
    ) : null;
  }

  const shopError = fieldError("shop_name");
  const emailError = emailTaken ? t("error.email_taken") : fieldError("email");
  const passwordError = fieldError("password");

  return (
    <main className="grid min-h-svh flex-1 lg:grid-cols-2">
      <AuthBrandPanel />
      <section className="relative flex flex-col bg-background">
        <div className="flex items-center justify-end gap-1 p-4">
          <LangToggle />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 pb-12">
          <div className="flex flex-col gap-3 lg:hidden">
            <span className="grid size-12 place-items-center rounded-lg bg-card ring-1 ring-border">
              <Image src="/logo.png" alt="" width={40} height={40} priority />
            </span>
            <p className="text-xl font-semibold tracking-tight">CODGuard</p>
          </div>

          <div className="rounded-lg border bg-card p-6 sm:p-8">
            <form className="flex flex-col gap-5" onSubmit={submit}>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">{t("signup.title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("signup.subtitle")}</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="shop">{t("settings.shop")}</Label>
                <div className="relative">
                  <StoreIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="shop"
                    required
                    maxLength={120}
                    autoComplete="organization"
                    className="h-11 pl-9"
                    aria-invalid={shopError ? true : undefined}
                    aria-describedby={shopError ? "shop-note" : undefined}
                    value={shop}
                    onChange={(e) => setShop(e.target.value)}
                  />
                </div>
                {note("shop-note", shopError)}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">{t("login.email")}</Label>
                <div className="relative">
                  <MailIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="username"
                    className="h-11 pl-9"
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? "email-note" : undefined}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                {note("email-note", emailError)}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">{t("login.password")}</Label>
                <div className="relative">
                  <LockIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={show ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    className="h-11 pr-12 pl-9"
                    aria-invalid={passwordError ? true : undefined}
                    aria-describedby="password-hint"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="absolute top-0 right-0 size-11"
                    aria-label={t(show ? "login.hide" : "login.show")}
                    aria-pressed={show}
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                  </Button>
                </div>
                <div className="flex items-center gap-1" aria-hidden>
                  {[1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-1.5 flex-1 rounded-full bg-muted transition-colors",
                        score >= i && (score === 1 ? "bg-destructive" : score === 2 ? "bg-warning" : "bg-success"),
                      )}
                    />
                  ))}
                </div>
                <p id="password-hint" className="text-sm text-muted-foreground">
                  {password ? t(`signup.strength${score}` as "signup.strength1") : t("signup.passwordHint")}
                </p>
                {note("password-note", passwordError)}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="confirm">{t("signup.confirm")}</Label>
                <div className="relative">
                  <LockIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="confirm"
                    type={show ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    className="h-11 pl-9"
                    aria-invalid={mismatch || undefined}
                    aria-describedby={mismatch ? "confirm-note" : undefined}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
                {note("confirm-note", mismatch ? t("signup.mismatch") : null)}
              </div>

              {general && (
                <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
                  <TriangleAlertIcon aria-hidden />
                  <AlertDescription>
                    {error instanceof ApiError && error.status === 404
                      ? t("signup.disabled")
                      : error instanceof ApiError && error.status === 429
                        ? t("signup.too_many")
                        : errorText(error)}
                  </AlertDescription>
                </Alert>
              )}

              <Button type="submit" loading={busy} disabled={mismatch} className="h-11 text-base">
                {t("signup.submit")}
              </Button>
            </form>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {t("signup.haveAccount")}{" "}
            <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline">
              {t("signup.signIn")}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
