"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LangToggle } from "@/components/lang-toggle";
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
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function login(path: string, credentials?: { email: string; password: string }) {
    setBusy(true);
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
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div>
        <Image src="/logo.png" alt="" width={64} height={64} priority />
        <p className="mt-2 text-3xl font-bold text-primary">CODGuard</p>
        <p className="mt-1 text-muted-foreground">{t("app.tagline")}</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          login("/api/auth/login", { email, password });
        }}
      >
        <h1 className="text-xl font-semibold">{t("login.title")}</h1>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">{t("login.email")}</Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            required
            className="h-11"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="password">{t("login.password")}</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            className="h-11"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(error)}
          </p>
        )}
        <Button type="submit" disabled={busy} className="h-11 text-base">
          {busy ? t("common.loading") : t("login.submit")}
        </Button>
        {DEMO && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            className="h-11 text-base"
            onClick={() => login("/api/auth/demo")}
          >
            {t("login.demo")}
          </Button>
        )}
      </form>
      <div className="-ml-2.5">
        <LangToggle />
      </div>
    </main>
  );
}
