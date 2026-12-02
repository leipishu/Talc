import { For, Show, createMemo } from "solid-js";
import { currentMode, fileName, sessions } from "../../app/modes/store";
import { propsOpen, setPropsOpen } from "../../app/store";
import { t } from "../../i18n";
import { readList, readText, splitFrontMatter } from "../../doc/frontmatter";
import { IconChevronDown } from "../icons";
import { PropsForm } from "./PropsForm";

/** 正文顶部的属性条：折叠时两行摘要（标题一行、日期与标签一行），点开就地变成表单。
 *  入口常驻在纸上，所以不需要记"属性藏在标题栏文件名后面"。 */
export function PropsBar() {
  const id = () => currentMode();
  const text = () => {
    const mode = id();
    return mode ? sessions[mode].text : "";
  };

  const present = createMemo(() => splitFrontMatter(text()).present);
  const title = () => {
    const mode = id();
    return readText(text(), "title") || (mode ? fileName(mode).replace(/\.mdx?$/i, "") : "");
  };
  const date = () => readText(text(), "date") || readText(text(), "pubDate");
  const tags = () => {
    const list = readList(text(), "tags");
    return list.length > 0 ? list : readList(text(), "categories");
  };
  const draft = () => /^(true|yes|1)$/i.test(readText(text(), "draft"));
  const hasMeta = () => present() && (date() !== "" || tags().length > 0);

  return (
    <div class="propsbar" classList={{ "is-open": propsOpen() }}>
      <button
        class="propsbar__summary"
        aria-expanded={propsOpen()}
        title={propsOpen() ? t("props.collapse") : t("props.expand")}
        onClick={() => setPropsOpen(!propsOpen())}
      >
        <span class="propsbar__line">
          <span class="propsbar__title" classList={{ "is-empty": !present() }}>
            {present() ? title() || t("meta.titlePlaceholder") : t("props.empty")}
          </span>
          <Show when={draft()}>
            <span class="propsbar__badge">{t("meta.draft")}</span>
          </Show>
          <span class="propsbar__spacer" />
          <span class="propsbar__hint">{propsOpen() ? t("props.collapse") : t("props.edit")}</span>
          <IconChevronDown size={11} />
        </span>

        <Show when={hasMeta()}>
          <span class="propsbar__line propsbar__line--meta">
            <Show when={date()}>
              <span class="propsbar__meta">{date()}</span>
            </Show>
            <For each={tags().slice(0, 4)}>{(tag) => <span class="propsbar__tag">{tag}</span>}</For>
            <Show when={tags().length > 4}>
              <span class="propsbar__meta">+{tags().length - 4}</span>
            </Show>
          </span>
        </Show>
      </button>

      <Show when={propsOpen()}>
        <div class="propsbar__body">
          <PropsForm />
        </div>
      </Show>
    </div>
  );
}
