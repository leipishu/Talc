import { createSignal } from "solid-js";
import { enUS } from "./en-US";
import { zhCN, type MessageKey } from "./zh-CN";

export type Locale = "zh-CN" | "en-US";

const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  "zh-CN": zhCN,
  "en-US": enUS,
};

const STORAGE_KEY = "talc.locale";

function initial(): Locale {
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (fromUrl === "en-US" || fromUrl === "zh-CN") return fromUrl;

  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === "en-US" || saved === "zh-CN") return saved;

  return navigator.language.startsWith("zh") ? "zh-CN" : "en-US";
}

const [locale, setLocaleSignal] = createSignal<Locale>(initial());

export { locale };

export function setLocale(next: Locale): void {
  setLocaleSignal(next);
  window.localStorage.setItem(STORAGE_KEY, next);
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let text = dictionaries[locale()][key];
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}
