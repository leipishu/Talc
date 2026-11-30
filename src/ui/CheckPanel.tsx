import { For, Show, createEffect, createSignal, on, onMount } from "solid-js";
import { useMode } from "../app/modes/context";
import { checkDocument, isDesktop, type Issue } from "../ipc";

const LEVEL: Record<Issue["level"], string> = {
  error: "错误",
  warn: "警告",
  note: "提示",
};

export function CheckPanel() {
  const ctx = useMode();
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
      setIssues(await checkDocument(ctx.session.docPath, ctx.session.text));
    } catch {
      setIssues([]);
    } finally {
      setBusy(false);
    }
  };

  onMount(() => void run());
  // 换文档才重跑；正文变化不自动触发，避免每敲一个字就全量检查。
  createEffect(
    on(
      () => ctx.session.docPath,
      () => void run(),
      { defer: true },
    ),
  );

  return (
    <div class="check">
      <div class="check__head">
        <span>{issues() === null ? "检查中…" : `${issues()?.length ?? 0} 项`}</span>
        <button class="check__run" onClick={() => void run()} disabled={busy()}>
          重新检查
        </button>
      </div>

      <Show when={(issues()?.length ?? 0) > 0} fallback={<p class="bl-empty">没有发现问题。</p>}>
        <For each={issues() ?? []}>
          {(item) => (
            <div class="check__item" classList={{ [`is-${item.level}`]: true }}>
              <span class="check__level">{LEVEL[item.level]}</span>
              <span class="check__message">{item.message}</span>
              <Show when={item.line > 0}>
                <span class="check__line">{item.line}</span>
              </Show>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
}
