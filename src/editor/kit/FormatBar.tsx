import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { EditorView } from "@codemirror/view";
import { t } from "../../i18n";
import { runFormat } from "../format";
import { EDITOR_COMMANDS } from "./commands";
import type { EditorCommand } from "./commands";

/** 按钮上的提示：短名字 + 快捷键（有的话）。 */
function titleOf(command: EditorCommand): string {
  const label = t(command.label);
  return command.hint ? `${label} ${t(command.hint)}` : label;
}

/** 只管编辑器的顶部格式栏。博客挂在直观模式，笔记也挂同一份——
 *  按钮全部来自 `kit/commands` 那张表，和斜杠菜单同源。
 *
 *  `view` 用访问器传进来：博客按窗格取，笔记按叶子取，谁都不用知道对方的 store。 */
export function FormatBar(props: { view: () => EditorView | null }) {
  return (
    <div class="toolbar" role="toolbar" aria-label={t("fmt.toolbar")}>
      <For each={EDITOR_COMMANDS}>
        {(group) => (
          <div class="toolbar__group">
            <For each={group}>
              {(command) => (
                <button
                  class="toolbar__btn"
                  title={titleOf(command)}
                  aria-label={titleOf(command)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runFormat(props.view(), command.id)}
                >
                  <Show
                    when={command.icon}
                    fallback={<span class="toolbar__label">{command.text}</span>}
                  >
                    {(icon) => <Dynamic component={icon()} size={16} />}
                  </Show>
                </button>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
