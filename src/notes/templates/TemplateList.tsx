import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { PRESETS } from "./templates";
import type { TemplateRef } from "./templates";

/** 左侧模板列表：内置预设在上，"我的模板"在下。
 *  两段之间用一条小标题分开——它们来源不同，混成一个列表会让人以为
 *  "会议记录"也是自己建的。 */

export interface Selection {
  kind: "preset" | "file";
  id: string;
}

export function TemplateList(props: {
  selected: Selection;
  files: TemplateRef[];
  onPick: (selection: Selection) => void;
  onNew: () => void;
}) {
  // 传访问器而不是布尔值：`row()` 只在 For 的回调里跑一次，
  // 传布尔值的话选中状态永远不会跟着变
  const row = (active: () => boolean, label: string, onPick: () => void) => (
    <button class="nnew__row" classList={{ "is-on": active() }} onClick={onPick}>
      {label}
    </button>
  );

  return (
    <div class="nnew__side">
      <div class="nnew__list">
        <div class="nnew__group">{t("notes.newNote.presets")}</div>
        <For each={PRESETS}>
          {(preset) =>
            row(
              () => props.selected.kind === "preset" && props.selected.id === preset.id,
              t(preset.nameKey),
              () => props.onPick({ kind: "preset", id: preset.id }),
            )
          }
        </For>

        <div class="nnew__group">{t("notes.newNote.mine")}</div>
        <Show
          when={props.files.length > 0}
          fallback={<p class="nnew__empty">{t("notes.newNote.noTemplates")}</p>}
        >
          <For each={props.files}>
            {(file) =>
              row(
                () => props.selected.kind === "file" && props.selected.id === file.path,
                file.title,
                () => props.onPick({ kind: "file", id: file.path }),
              )
            }
          </For>
        </Show>
      </div>

      <button class="nnew__new" onClick={props.onNew}>
        {t("notes.newNote.newTemplate")}
      </button>
    </div>
  );
}
