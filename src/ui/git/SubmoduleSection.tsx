import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { SubmoduleInfo } from "../../ipc";
import { Section } from "./Section";
import type { Git } from "./useGit";

function stateLabel(sub: SubmoduleInfo): string {
  if (!sub.initialized) return t("git.submoduleUninitialized");
  if (sub.dirty) return t("git.submoduleDirty");
  if (sub.out_of_sync) return t("git.submoduleOutOfSync");
  return t("git.submoduleClean");
}

function headText(sub: SubmoduleInfo): string {
  if (!sub.initialized) return sub.recorded ? `→ ${sub.recorded}` : "";
  const parts = [sub.head];
  if (sub.out_of_sync && sub.recorded) parts.push(`→ ${sub.recorded}`);
  if (sub.ahead > 0 || sub.behind > 0) parts.push(`↑${sub.ahead} ↓${sub.behind}`);
  return parts.filter(Boolean).join(" ");
}

/** 子模块行第二行：提交 / 记录差异、分支与状态标签。 */
function SubmoduleMeta(props: { sub: SubmoduleInfo }) {
  const sub = () => props.sub;
  const attention = () => !sub().initialized || sub().dirty || sub().out_of_sync;
  return (
    <span
      style={{
        display: "flex",
        "align-items": "center",
        gap: "5px",
        "font-size": "var(--fs-meta)",
        color: "var(--text-3)",
        "font-family": "var(--font-mono)",
      }}
    >
      <span>{headText(sub())}</span>
      <Show when={sub().branch}>
        <span style={{ color: "var(--accent)" }}>{sub().branch}</span>
      </Show>
      <span
        class="bsearch__tag"
        style={{ color: attention() ? "var(--modified)" : "var(--text-3)" }}
      >
        {stateLabel(sub())}
      </span>
    </span>
  );
}

function SubmoduleRow(props: { sub: SubmoduleInfo; git: Git }) {
  const sub = () => props.sub;
  return (
    <li style={{ height: "auto", padding: "4px 2px", "align-items": "center" }}>
      <span
        class="git-path"
        style={{
          flex: "1",
          "min-width": "0",
          display: "flex",
          "flex-direction": "column",
          gap: "1px",
        }}
      >
        <span
          title={sub().path}
          style={{ overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}
        >
          {sub().path}
        </span>
        <SubmoduleMeta sub={sub()} />
      </span>
      <button
        type="button"
        class="git-mini"
        style={{ opacity: "1" }}
        title={t("git.submoduleUpdateOne")}
        disabled={props.git.busy()}
        onClick={() => props.git.submoduleUpdate(sub().path)}
      >
        ↻
      </button>
    </li>
  );
}

/** 子模块分组：显示每个子模块的检出提交 / 记录提交与工作区状态，支持逐个或全部更新。 */
export function SubmoduleSection(props: { git: Git }) {
  const subs = () => props.git.status()?.submodules ?? [];

  return (
    <Show when={subs().length > 0}>
      <Section
        id="submodules"
        title={t("git.sectionSubmodules")}
        count={subs().length}
        actions={
          <>
            <button
              type="button"
              class="git-linkbtn"
              disabled={props.git.busy()}
              onClick={() => props.git.submoduleSync()}
            >
              {t("git.submoduleSync")}
            </button>
            <button
              type="button"
              class="git-linkbtn"
              disabled={props.git.busy()}
              onClick={() => props.git.submoduleUpdate()}
            >
              {t("git.submoduleUpdateAll")}
            </button>
          </>
        }
      >
        <ul class="git-list">
          <For each={subs()}>{(sub) => <SubmoduleRow sub={sub} git={props.git} />}</For>
        </ul>
      </Section>
    </Show>
  );
}
