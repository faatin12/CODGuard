"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import bn from "@/messages/bn.json";
import en from "@/messages/en.json";
import { ApiError } from "@/lib/api";

export type Lang = "bn" | "en";
export type MessageKey = keyof typeof bn;

const MESSAGES: Record<Lang, Record<MessageKey, string>> = { bn, en };
const STORAGE_KEY = "codguard-lang";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readLang(): Lang {
  return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "bn";
}

function setLang(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  listeners.forEach((listener) => listener());
}

// Each component reads the store itself (no context): while a component hydrates, React
// uses the server snapshot ("bn"), so late-hydrating Suspense boundaries never mismatch.
function useLang(): Lang {
  return useSyncExternalStore<Lang>(subscribe, readLang, () => "bn");
}

export function LangProvider({ children }: { children: React.ReactNode }) {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return children;
}

export function useT() {
  const lang = useLang();
  return useMemo(() => {
    const t = (key: MessageKey, vars: Record<string, string | number> = {}) =>
      MESSAGES[lang][key].replace(/\{(\w+)\}/g, (match, name) => String(vars[name] ?? match));
    const errorText = (error: unknown) => {
      const key = `error.${error instanceof ApiError ? error.code : "server"}`;
      return t(key in bn ? (key as MessageKey) : "error.server");
    };
    return { t, lang, setLang, errorText };
  }, [lang]);
}
