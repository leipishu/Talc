/** 用户自定义斜杠片段：触发词 + 模板体。
 *
 *  配置以 JSON 文本保存在设置里，支持两种写法：
 *    - 对象：`{ "post": "---\\ntitle: ${title}\\n---\\n$0" }`
 *    - 数组：`[{ "trigger": "post", "body": "..." }]`
 *  模板语法沿用 CodeMirror snippet：`${name}` / `${1:默认值}` 为占位字段，`$0` 是最后落点。
 *  这里只做解析与收敛，不碰编辑器状态，方便单测。 */

export interface Snippet {
  trigger: string;
  body: string;
}

export const SNIPPET_LIMITS = {
  count: 100,
  trigger: 32,
  body: 5000,
  raw: 20000,
} as const;

function cleanTrigger(value: string): string {
  // 用户在配置里写了前导 `/` 也认：斜杠由菜单负责，触发词本身不带
  return value.trim().replace(/^\/+/, "").trim().slice(0, SNIPPET_LIMITS.trigger);
}

function cleanBody(value: string): string {
  return value.length > SNIPPET_LIMITS.body ? value.slice(0, SNIPPET_LIMITS.body) : value;
}

/** 解析设置里的片段 JSON。坏 JSON / 非法条目直接忽略，返回空数组或有效部分。 */
export function parseSnippets(raw: string): Snippet[] {
  const text = raw.trim();
  if (!text) return [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }

  const out: Snippet[] = [];
  const seen = new Set<string>();
  const push = (triggerRaw: unknown, bodyRaw: unknown): void => {
    if (typeof triggerRaw !== "string" || typeof bodyRaw !== "string") return;
    const trigger = cleanTrigger(triggerRaw);
    const body = cleanBody(bodyRaw);
    if (!trigger || !body || /[\s/]/.test(trigger) || seen.has(trigger)) return;
    if (out.length >= SNIPPET_LIMITS.count) return;
    seen.add(trigger);
    out.push({ trigger, body });
  };

  if (Array.isArray(data)) {
    for (const item of data) {
      if (item && typeof item === "object") {
        const entry = item as Record<string, unknown>;
        push(entry.trigger, entry.body);
      }
    }
  } else if (data && typeof data === "object") {
    for (const [trigger, body] of Object.entries(data as Record<string, unknown>)) {
      push(trigger, body);
    }
  }
  return out;
}
