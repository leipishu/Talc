/** 把浏览器计算后的 `color(srgb …)` 颜色转成 Mermaid 能解析的 `rgb()/rgba()`。
 *
 *  设计令牌里的 `--bg-inset` / `--bg-elevated` 是 `color-mix(in srgb, …)`；
 *  自定义属性读到的是未求值的 `color-mix()`，挂到元素上取 `color` 得到的是
 *  `color(srgb 0.47 0.47 0.50 / 0.2)`。Mermaid 12 的颜色解析器只认 hex / rgb /
 *  hsl 等传统写法，遇到这两种格式会直接抛 `Unsupported color format`。 */

const SRGB = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i;

export function srgbToRgb(value: string): string | null {
  const match = SRGB.exec(value.trim());
  if (!match) return null;
  const channel = (text: string) => Math.max(0, Math.min(255, Math.round(Number(text) * 255)));
  const r = channel(match[1] ?? "0");
  const g = channel(match[2] ?? "0");
  const b = channel(match[3] ?? "0");
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (!Number.isFinite(alpha)) return null;
  if (alpha >= 1) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
}

/** 把任意 CSS 颜色（含 `color-mix()` / `var()`）解析成 Mermaid 能吃的具体颜色。 */
export function concreteColor(raw: string, fallback = ""): string {
  const value = raw.trim();
  if (!value) return fallback;
  const direct = srgbToRgb(value);
  if (direct) return direct;
  if (!value.includes("color-mix(") && !value.includes("var(")) return value;
  if (typeof document === "undefined") return fallback;
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = value;
  document.body.append(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return srgbToRgb(computed) ?? computed ?? fallback;
}

/** 读取设计令牌并解析成 Mermaid 能解析的具体颜色。 */
export function cssToken(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return concreteColor(value, fallback);
}
