import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { PropRow } from "./PropRow";
import { usePropEditor } from "./usePropEditor";
import { isImeKey } from "../../app/ime";

/** 属性面板：读写 front-matter，但只改被编辑的那一行。
 *  写回走 `doc/frontmatter` 的最小补丁，注释、键序、引号风格都保留。 */
export function PropsPane() {
  const editor = usePropEditor();
  const [key, setKey] = createSignal("");
  const [value, setValue] = createSignal("");

  const add = (): void => {
    editor.add(key(), value());
    setKey("");
    setValue("");
  };

  return (
    <div class="npane">
      <Show when={editor.tab()} fallback={<p class="empty-state">{t("notes.aside.noNote")}</p>}>
        <p class="npane__lead">{t("notes.props.lead", { count: editor.fields().length })}</p>

        <For each={editor.fields()}>
          {(field) => (
            <PropRow
              name={field.key}
              value={field.value}
              onChange={(raw) => editor.edit(field.key, raw, field.value)}
              onRemove={() => editor.remove(field.key)}
            />
          )}
        </For>

        <div class="nprop nprop--add">
          <input
            class="nprop__key-input"
            placeholder={t("notes.props.key")}
            value={key()}
            onInput={(event) => setKey(event.currentTarget.value)}
          />
          <input
            class="nprop__value"
            placeholder={t("notes.props.value")}
            value={value()}
            onInput={(event) => setValue(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (isImeKey(event)) return;
              if (event.key === "Enter") add();
            }}
          />
          <button class="nprop__add" title={t("notes.props.add")} onClick={add}>
            +
          </button>
        </div>
      </Show>
    </div>
  );
}
