"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { AuthBrandPanel } from "@/components/auth-brand-panel";
import { LangToggle } from "@/components/lang-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { send } from "@/lib/api";
import { useT } from "@/lib/i18n";

const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";

export default function LoginPage() {
  const { t, errorText } = useT();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<"login" | "demo" | null>(null);

  async function login(path: string, credentials?: { email: string; password: string }) {
    setBusy(credentials ? "login" : "demo");
    setError(null);
    try {
      await send(path, credentials);
      setPassword("");
      // Only same-site paths: "//host" would be an open redirect.
      const next = new URLSearchParams(window.location.search).get("next") ?? "";
      router.replace(/^\/(?!\/)/.test(next) ? next : "/orders");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="grid min-h-svh flex-1 lg:grid-cols-2">
      <AuthBrandPanel />

      {/* Form side. */}
      <section className="relative flex flex-col bg-background">
        <div className="flex items-center justify-end gap-1 p-4">
          <LangToggle />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-5 pb-12">
          <div className="flex flex-col gap-3 lg:hidden">
            <span className="grid size-12 place-items-center rounded-lg bg-card ring-1 ring-border">
              <Image src="/logo.png" alt="" width={40} height={40} priority />
            </span>
            <p className="text-xl font-semibold tracking-tight">CODGuard</p>
            <p className="text-muted-foreground">{t("app.tagline")}</p>
          </div>

          <div className="rounded-lg border bg-card p-6 sm:p-8">
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                login("/api/auth/login", { email, password });
              }}
            >
              <div>
                <h1 className="text-xl font-semibold tracking-tight">{t("login.title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("login.subtitle")}</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">{t("login.email")}</Label>
                <div className="relative">
                  <MailIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="username"
                    required
                    className="h-11 pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">{t("login.password")}</Label>
                <div className="relative">
                  <LockIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    className="h-11 pr-12 pl-9"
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
              </div>

              {error !== null && (
                <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
                  <TriangleAlertIcon aria-hidden />
                  <AlertDescription>{errorText(error)}</AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                loading={busy === "login"}
                disabled={busy !== null}
                className="h-11 text-base"
              >
                {t("login.submit")}
              </Button>

              {DEMO && (
                <>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="h-px flex-1 bg-border" />
                    {t("login.or")}
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    loading={busy === "demo"}
                    disabled={busy !== null}
                    className="h-11 text-base"
                    onClick={() => login("/api/auth/demo")}
                  >
                    {t("login.demo")}
                  </Button>
                </>
              )}
            </form>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {t("login.noAccount")}{" "}
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline">
              {t("login.create")}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
