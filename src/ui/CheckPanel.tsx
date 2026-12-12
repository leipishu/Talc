import { For, Show, createEffect, createMemo, createSignal, on, onMount } from "solid-js";
import { hasMessage, t } from "../i18n";
import type { MessageKey } from "../i18n";
import { useMode } from "../app/modes/context";
import { revealLine } from "../app/modes/scroll";
import { checkDocument, isDesktop, type Issue } from "../ipc";
import { Button } from "./kit/core/Button";

/** 严重度就是阅读顺序：分组与排序都按这张表走，不跟后端返回顺序。
 *  表里没有的等级排到最后，但仍然显示，不静默丢掉。 */
const ORDER = ["error", "warn", "note"] as const;
const RANK: Record<string, number> = { error: 0, warn: 1, note: 2 };

/** 文案在渲染时求值。写成模块级常量会把语言钉在首次 import 的那一刻，
 *  切语言之后等级词不会跟着换。 */
function levelLabel(level: string): string {
  if (level === "error") return t("check.error");
  if (level === "warn") return t("check.warn");
  if (level === "note") return t("check.note");
  return level;
}

/** 句子在 `check.issue.<name>` 里，Rust 只给 code（`check.<name>`）与 detail——
 *  界面语言由前端定。缺键时退回 code 本身：比整栏空白强，也说明该补文案了。 */
function issueText(issue: Issue): string {
  const key = `check.issue.${issue.code.replace(/^check\./, "")}`;
  return hasMessage(key) ? t(key as MessageKey, { detail: issue.detail }) : issue.code;
}

/** 一条问题：整行可点，点了把光标送到出错行。
 *  消息最多两行，完整文本挂在 title 上——侧栏只有约 178px，单行省略会吞掉半句。 */
function IssueRow(props: { issue: Issue }) {
  const linkable = () => props.issue.line > 0;
  const jump = () => revealLine(props.issue.line);

  return (
    <div
      class="check__item"
      data-level={props.issue.level}
      role={linkable() ? "button" : undefined}
      tabIndex={linkable() ? 0 : undefined}
      title={issueText(props.issue)}
      onClick={() => linkable() && jump()}
      onKeyDown={(event) => {
        if (!linkable() || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        jump();
      }}
    >
      <span class="check__message">{issueText(props.issue)}</span>
      <Show when={linkable()}>
        <span class="check__line">L{props.issue.line}</span>
      </Show>
    </div>
  );
}

/** 检查结果的取数：挂载时跑一次，换文档再跑一次。
 *  正文变化不自动触发——每敲一个字就全量检查，长文里就是输入延迟。 */
function useIssues(read: { text: () => string; path: () => string | null }) {
  const [issues, setIssues] = createSignal<Issue[] | null>(null);
  const [busy, setBusy] = createSignal(false);

  const run = async () => {
    if (busy()) return;
    if (!isDesktop) {
      setIssues([]);
      return;
    }
    setBusy(true);
    try {
      setIssues(await checkDocument(read.path(), read.text()));
    } catch {
      setIssues([]);
    } finally {
      setBusy(false);
    }
  };

  onMount(() => void run());
  createEffect(on(read.path, () => void run(), { defer: true }));

  return { issues, busy, run };
}

export function CheckPanel() {
  const ctx = useMode();
  const { issues, busy, run } = useIssues({
    text: () => ctx.session.text,
    path: () => ctx.session.docPath,
  });

  /** 先按严重度、再按行号：同一组从上往下扫，位置是连续的。 */
  const groups = createMemo(() => {
    const buckets: { level: string; items: Issue[] }[] = ORDER.map((level) => ({
      level,
      items: [],
    }));
    const sorted = [...(issues() ?? [])].sort(
      (a, b) =>
        (RANK[a.level] ?? ORDER.length) - (RANK[b.level] ?? ORDER.length) || a.line - b.line,
    );
    for (const item of sorted) {
      const bucket = buckets.find((candidate) => candidate.level === item.level);
      if (bucket) bucket.items.push(item);
      else buckets.push({ level: item.level, items: [item] });
    }
    return buckets.filter((bucket) => bucket.items.length > 0);
  });

  const total = () => issues()?.length ?? 0;

  return (
    <div class="check">
      <div class="check__head">
        <span>{issues() === null ? t("check.running") : t("check.count", { count: total() })}</span>
        <Button size="sm" appearance="ghost" disabled={busy()} onClick={() => void run()}>
          {t("check.run")}
        </Button>
      </div>

      {/* 检查中不显示「没有发现问题」：null 是还没结果，0 才是真的没问题 */}
      <Show when={issues() !== null}>
        <Show when={total() > 0} fallback={<p class="empty-state">{t("site.checkEmpty")}</p>}>
          <For each={groups()}>
            {(group) => (
              <>
                <p class="check__title">
                  {levelLabel(group.level)} · {group.items.length}
                </p>
                <For each={group.items}>{(item) => <IssueRow issue={item} />}</For>
              </>
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}
