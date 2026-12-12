import { createSignal } from "solid-js";
import enUS from "./en-US.json";
import zhCN from "./zh-CN.json";

/** 词典是项目级的：所有模式、面板、命令共用一份，键由中文表推导。
 *  两份 JSON 必须键完全一致，`Record<MessageKey, string>` 会在编译期拦下缺键与多键。 */
export type Locale = "zh-CN" | "en-US";
export type MessageKey = keyof typeof zhCN;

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

/** 语言不只影响文案：读屏、断词、拼写检查都读 `<html lang>`。 */
function applyDocumentLang(next: Locale): void {
  document.documentElement.lang = next;
}

export { locale };

applyDocumentLang(locale());

export function setLocale(next: Locale): void {
  setLocaleSignal(next);
  window.localStorage.setItem(STORAGE_KEY, next);
  applyDocumentLang(next);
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

/** 动态拼出来的键先问再取：`check.issue.<code>`、`errors.<code>` 这类键由数据决定，
 *  缺一条时 `t()` 会拿到 undefined，随后 `replaceAll` 直接抛错。
 *  缺键时调用方退到数据本身（如 code），界面不会白掉。 */
export function hasMessage(key: string): boolean {
  return Object.hasOwn(dictionaries[locale()], key);
}
