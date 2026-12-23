function key(root: string | null): string {
  return `talc.git.msg.${root ?? ""}`;
}

/** 每个仓库最近 20 条提交信息，供输入框里用 ↑ / ↓ 呼出。 */
export function loadCommitHistory(root: string | null): string[] {
  try {
    const raw = window.localStorage.getItem(key(root));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function rememberCommitMessage(root: string | null, message: string): void {
  const trimmed = message.trim();
  if (!trimmed) return;
  const next = [trimmed, ...loadCommitHistory(root).filter((item) => item !== trimmed)].slice(
    0,
    20,
  );
  try {
    window.localStorage.setItem(key(root), JSON.stringify(next));
  } catch {
    // 存储不可用时只是没有历史消息
  }
}
