/** 快捷键组合的规范化、显示与事件解析。
 *
 *  存储与比较统一用规范串：修饰键固定按 Ctrl、Alt、Shift 的顺序，字母大写，
 *  符号保持原样，例如 `Ctrl+Shift+F`、`Ctrl+\`、`Ctrl+Alt+Left`。
 *  `Ctrl` 同时代表 Windows/Linux 的 Ctrl 与 macOS 的 Command——应用是桌面壳，
 *  不把平台差异泄漏到设置文件里。 */

const MODIFIER_ORDER = ["Ctrl", "Alt", "Shift"] as const;

const KEY_ALIASES: Record<string, string> = {
  esc: "Esc",
  escape: "Esc",
  tab: "Tab",
  enter: "Enter",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  arrowleft: "Left",
  left: "Left",
  arrowright: "Right",
  right: "Right",
  arrowup: "Up",
  up: "Up",
  arrowdown: "Down",
  down: "Down",
};

function normalizeKey(raw: string): string | null {
  const token = raw.trim();
  if (!token) return null;
  const lower = token.toLowerCase();
  const alias = KEY_ALIASES[lower];
  if (alias) return alias;
  if (/^f([1-9]|1[0-2])$/.test(lower)) return lower.toUpperCase();
  if (token.length === 1) return /[a-z]/.test(token) ? token.toUpperCase() : token;
  return null;
}

function modifierOf(part: string): string | null {
  const lower = part.toLowerCase();
  if (["ctrl", "control", "meta", "cmd", "command", "mod"].includes(lower)) return "Ctrl";
  if (lower === "alt" || lower === "option") return "Alt";
  if (lower === "shift") return "Shift";
  return null;
}

/** 把任意写法的组合键收敛成规范串；不合法（缺少修饰键、纯修饰键、未知键）返回 null。
 *  仅允许 F1–F12 无修饰单独触发，避免把普通字母绑成全局快捷键。 */
export function normalizeCombo(input: string): string | null {
  const modifiers = new Set<string>();
  let key: string | null = null;

  for (const part of input.split("+").map((item) => item.trim())) {
    if (!part) continue;
    const modifier = modifierOf(part);
    if (modifier) {
      modifiers.add(modifier);
      continue;
    }
    if (key !== null) return null;
    key = normalizeKey(part);
    if (!key) return null;
  }

  if (!key) return null;
  if (modifiers.size === 0 && !isFunctionKey(key)) return null;

  const ordered = MODIFIER_ORDER.filter((name) => modifiers.has(name));
  return [...ordered, key].join("+");
}

export function isFunctionKey(key: string): boolean {
  return /^F([1-9]|1[0-2])$/.test(key);
}

/** 规范串里是否带有修饰键（F 键可以没有）。 */
export function hasModifier(combo: string): boolean {
  return combo.startsWith("Ctrl+") || combo.startsWith("Alt+") || combo.startsWith("Shift+");
}

function tokenFromCode(code: string): string | null {
  if (!code) return null;
  if (code.startsWith("Key")) return code.slice(3).toUpperCase();
  if (code.startsWith("Digit")) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  const map: Record<string, string> = {
    Backslash: "\\",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Semicolon: ";",
    Quote: "'",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backquote: "`",
    Space: "Space",
    Tab: "Tab",
    Enter: "Enter",
    Escape: "Esc",
    Backspace: "Backspace",
    Delete: "Delete",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    ArrowUp: "Up",
    ArrowDown: "Down",
  };
  return map[code] ?? null;
}

function tokenFromKey(key: string): string | null {
  if (!key || key === "Unidentified" || key === "Dead") return null;
  if (key.length === 1) return normalizeKey(key);
  return normalizeKey(key);
}

/** 键盘事件 → 规范组合串。只处理带修饰键或功能键的事件；普通输入返回 null，
 *  这样全局监听在打字路径上几乎没有开销。 */
export function comboFromEvent(event: KeyboardEvent): string | null {
  if (event.repeat) return null;
  const ctrl = event.ctrlKey || event.metaKey;
  const alt = event.altKey;
  const shift = event.shiftKey;
  const key = tokenFromCode(event.code) ?? tokenFromKey(event.key);
  if (!key) return null;
  if (!ctrl && !alt && !isFunctionKey(key)) return null;

  const parts: string[] = [];
  if (ctrl) parts.push("Ctrl");
  if (alt) parts.push("Alt");
  if (shift) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
}

/** 界面上展示的组合串：多组默认键用 ` / ` 连接。 */
export function displayCombos(combos: readonly string[]): string {
  return combos.length > 0 ? combos.join(" / ") : "—";
}
