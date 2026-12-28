import { createSignal } from "solid-js";
import type zhCN from "./zh-CN.json";

/** 词典是项目级的：所有模式、面板、命令共用一份，键由中文表推导。
 *  两份 JSON 必须键完全一致，`Record<MessageKey, string>` 会在编译期拦下缺键与多键。 */
export type Locale = "zh-CN" | "en-US";
export type MessageKey = keyof typeof zhCN;

type Dictionary = Record<string, string>;

const STORAGE_KEY = "talc.locale";

function initial(): Locale {
  // 单测在 node 里跑：没有 window / navigator，默认用中文词条，
  // 这样导入 t() 的纯逻辑模块（编辑器占位符等）可以直接被单测引用。
  if (typeof window === "undefined") return "zh-CN";
  const search = typeof window.location?.search === "string" ? window.location.search : "";
  const fromUrl = new URLSearchParams(search).get("lang");
  if (fromUrl === "en-US" || fromUrl === "zh-CN") return fromUrl;

  let saved: string | null;
  try {
    saved = window.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    saved = null;
  }
  if (saved === "en-US" || saved === "zh-CN") return saved;

  const language = typeof navigator === "undefined" ? "" : (navigator.language ?? "");
  return language.startsWith("zh") ? "zh-CN" : "en-US";
}

/** 词典分 core / rest 两片（由 tools/i18n-split.mjs 生成）：
 *  core 是笔记首屏静态闭包真正用到的键，启动时同步加载；
 *  rest 是其余模式的文案，浏览器首帧之后再按需取，切语言时整份加载。
 *  这样首屏不用解析、执行博客 / 设置 / 站点等用不到的文案。 */
const cores: Partial<Record<Locale, Dictionary>> = {};
const rests: Partial<Record<Locale, Dictionary>> = {};

async function loadCore(next: Locale): Promise<void> {
  if (cores[next]) return;
  const module =
    next === "zh-CN"
      ? await import("./generated/zh-CN.core.json")
      : await import("./generated/en-US.core.json");
  cores[next] = module.default as Dictionary;
}

async function loadRest(next: Locale): Promise<void> {
  if (rests[next]) return;
  const module =
    next === "zh-CN"
      ? await import("./generated/zh-CN.rest.json")
      : await import("./generated/en-US.rest.json");
  rests[next] = module.default as Dictionary;
}

const initialLocale = initial();
await loadCore(initialLocale);

const [locale, setLocaleSignal] = createSignal<Locale>(initialLocale);
/** rest 分片到货后递增：t() 读它，响应式界面会自动按新词典重算一次。 */
const [messagesRev, bumpMessages] = createSignal(0);

if (!import.meta.env.PROD) {
  // 开发与单测：同步补齐 rest，避免测试里 t() 取到半份词典
  await loadRest(initialLocale);
} else {
  // 生产：首帧不等 rest，空闲前并行取回；到货后触发一次文案刷新
  void loadRest(initialLocale)
    .then(() => bumpMessages((value) => value + 1))
    .catch(() => undefined);
}

/** 语言不只影响文案：读屏、断词、拼写检查都读 `<html lang>`。 */
function applyDocumentLang(next: Locale): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = next;
}

export { locale };

applyDocumentLang(locale());

export async function setLocale(next: Locale): Promise<void> {
  // 先等两份词典到货再切信号：否则界面会有一帧按旧词典取新语言的键
  await Promise.all([loadCore(next), loadRest(next)]);
  setLocaleSignal(next);
  bumpMessages((value) => value + 1);
  if (typeof window !== "undefined") window.localStorage?.setItem(STORAGE_KEY, next);
  applyDocumentLang(next);
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const active = locale();
  messagesRev();
  const text = cores[active]?.[key] ?? rests[active]?.[key] ?? key;
  if (!params) return text;
  let out = text;
  for (const [name, value] of Object.entries(params)) {
    out = out.replaceAll(`{${name}}`, String(value));
  }
  return out;
}

/** 动态拼出来的键先问再取：`check.issue.<code>`、`errors.<code>` 这类键由数据决定，
 *  缺一条时 `t()` 会拿到 undefined，随后 `replaceAll` 直接抛错。
 *  缺键时调用方退到数据本身（如 code），界面不会白掉。 */
export function hasMessage(key: string): boolean {
  const active = locale();
  messagesRev();
  return Object.hasOwn(cores[active] ?? {}, key) || Object.hasOwn(rests[active] ?? {}, key);
}
