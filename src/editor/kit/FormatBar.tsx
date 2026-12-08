import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { EditorView } from "@codemirror/view";
import type { ExtFeature, FeatureMode } from "../../app/features";
import { featureOn } from "../../ext/features";
import type { ExtKind } from "../../ext/blockSource";
import { t, type MessageKey } from "../../i18n";
import { Button } from "../../ui/kit/core/Button";
import { runFormat } from "../format";
import { insertExtBlock } from "../extInsert";
import { EDITOR_COMMANDS } from "./commands";
import type { EditorCommand } from "./commands";

/** 按钮上的提示：短名字 + 快捷键（有的话）。 */
function titleOf(command: EditorCommand): string {
  const label = t(command.label);
  return command.hint ? `${label} ${t(command.hint)}` : label;
}

/** 扩展块入口。图标用文字字形，不新增一套图标：这三块本身就不是常用动作。 */
const EXT_BUTTONS: { kind: ExtKind; feature: ExtFeature; label: MessageKey; glyph: string }[] = [
  { kind: "math", feature: "math", label: "fmt.math", glyph: "∑" },
  { kind: "mermaid", feature: "mermaid", label: "fmt.mermaid", glyph: "◇" },
  { kind: "canvas", feature: "canvas", label: "fmt.canvas", glyph: "▭" },
];

function ExtButtons(props: { view: () => EditorView | null; mode: FeatureMode }) {
  return (
    <Show when={EXT_BUTTONS.some((item) => featureOn(props.mode, item.feature))}>
      <div class="toolbar__group">
        <For each={EXT_BUTTONS}>
          {(item) => (
            <Show when={featureOn(props.mode, item.feature)}>
              <Button
                appearance="bare"
                class="toolbar__btn"
                label={t(item.label)}
                title={t(item.label)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertExtBlock(props.view(), item.kind)}
              >
                <span class="toolbar__label">{item.glyph}</span>
              </Button>
            </Show>
          )}
        </For>
      </div>
    </Show>
  );
}

/** 只管编辑器的顶部格式栏。博客挂在直观模式，笔记也挂同一份——
 *  按钮全部来自 `kit/commands` 那张表，和斜杠菜单同源。
 *
 *  `view` 用访问器传进来：博客按窗格取，笔记按叶子取，谁都不用知道对方的 store。
 *  `mode` 决定公式 / 图表 / 白板的入口是否出现。 */
export function FormatBar(props: { view: () => EditorView | null; mode: FeatureMode }) {
  return (
    <div class="toolbar" role="toolbar" aria-label={t("fmt.toolbar")}>
      <For each={EDITOR_COMMANDS}>
        {(group) => (
          <div class="toolbar__group">
            <For each={group}>
              {(command) => (
                <Button
                  appearance="bare"
                  class="toolbar__btn"
                  label={titleOf(command)}
                  title={titleOf(command)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runFormat(props.view(), command.id)}
                >
                  <Show
                    when={command.icon}
                    fallback={<span class="toolbar__label">{command.text}</span>}
                  >
                    {(icon) => <Dynamic component={icon()} size={16} />}
                  </Show>
                </Button>
              )}
            </For>
          </div>
        )}
      </For>
      <ExtButtons view={props.view} mode={props.mode} />
    </div>
  );
}
