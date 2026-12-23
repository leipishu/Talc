import { Show, createEffect, createSignal, on } from "solid-js";
import { useMode } from "../../app/modes/context";
import { focusPane, tabVirtual } from "../../app/modes/store";
import { t } from "../../i18n";
import { gitDiffStructured, type StructuredDiff } from "../../ipc";
import { DiffBody } from "./DiffBody";

/** key 形如 `新哈希|旧哈希|路径`（旧哈希可为空；兼容早期的 `哈希|路径`）。 */
function parseKey(key: string): { hash: string; path: string } | null {
  const parts = key.split("|");
  if (parts.length >= 3) {
    const path = parts.slice(2).join("|");
    return parts[0] && path ? { hash: parts[0], path } : null;
  }
  if (parts.length === 2 && parts[0] && parts[1]) return { hash: parts[0], path: parts[1] };
  return null;
}

/** 提交文件差异的标签页形态：占满整栏，直接复用差异面板的双栏 / 统一视图。 */
export function GitDiffPage() {
  const ctx = useMode();
  const root = () => ctx.session.root ?? "";
  const target = () => parseKey(tabVirtual(ctx.id, focusPane(ctx.id))?.key ?? "");
  const [diff, setDiff] = createSignal<StructuredDiff | null>(null);
  const [failed, setFailed] = createSignal(false);

  createEffect(
    on(
      () => [root(), target()?.hash, target()?.path] as const,
      ([dir, hash, path]) => {
        setDiff(null);
        setFailed(false);
        if (!dir || !hash || !path) {
          setFailed(true);
          return;
        }
        void gitDiffStructured(dir, path, false, hash)
          .then((value) => setDiff(value))
          .catch(() => setFailed(true));
      },
    ),
  );

  const title = () => target()?.path ?? "";

  return (
    <div class="gdiff">
      <Show
        when={diff()}
        fallback={<p class="empty-state">{failed() ? t("git.noDiff") : t("git.loading")}</p>}
      >
        {(value) => (
          <DiffBody
            state={{
              kind: "diff",
              diff: value(),
              title: title(),
              subtitle: target()?.hash.slice(0, 7),
            }}
          />
        )}
      </Show>
    </div>
  );
}
