import { Show, createSignal } from "solid-js";
import { t } from "../i18n";
import { useMode } from "../app/modes/context";
import { replaceDoc } from "../app/modes/store";
import {
  fromInputValue,
  readList,
  readText,
  setField,
  splitFrontMatter,
  toInputValue,
} from "../doc/frontmatter";
import { ChipInput } from "./ChipInput";
import { IconChevron } from "./icons";

function FieldGrid(props: {
  value: (key: string) => string;
  list: (key: string) => string[];
  write: (key: string, next: string | string[]) => void;
  isDraft: () => boolean;
}) {
  return (
    <div class="props__grid">
      <span class="props__key">日期</span>
      <input
        class="field field--date"
        type="datetime-local"
        value={toInputValue(props.value("date"))}
        onChange={(event) => props.write("date", fromInputValue(event.currentTarget.value))}
      />

      <span class="props__key">更新</span>
      <input
        class="field field--date"
        type="datetime-local"
        value={toInputValue(props.value("lastmod"))}
        onChange={(event) => props.write("lastmod", fromInputValue(event.currentTarget.value))}
      />

      <span class="props__key">分类</span>
      <ChipInput
        values={props.list("categories")}
        placeholder={t("props.add")}
        onChange={(next) => props.write("categories", next)}
      />

      <span class="props__key">标签</span>
      <ChipInput
        values={props.list("tags")}
        placeholder={t("props.add")}
        onChange={(next) => props.write("tags", next)}
      />

      <span class="props__key">状态</span>
      <div>
        <button
          class="switch"
          classList={{ "is-on": props.isDraft() }}
          role="switch"
          aria-checked={props.isDraft()}
          aria-label={t("props.draftState")}
          onClick={() => props.write("draft", props.isDraft() ? "false" : "true")}
        />
      </div>
    </div>
  );
}

export function Properties() {
  const ctx = useMode();
  const [collapsed, setCollapsed] = createSignal(false);

  const present = () => splitFrontMatter(ctx.text()).present;
  const value = (key: string) => readText(ctx.text(), key);
  const list = (key: string) => readList(ctx.text(), key);
  const write = (key: string, next: string | string[]) =>
    replaceDoc(setField(ctx.text(), key, next));
  const isDraft = () => value("draft") === "true";

  return (
    <Show when={present()} fallback={<p class="bl-empty">这一篇没有 front-matter。</p>}>
      <section class="props" classList={{ "is-collapsed": collapsed() }}>
        <header class="props__head">
          <button
            class="props__toggle"
            aria-label={collapsed() ? t("props.expand") : t("props.collapse")}
            onClick={() => setCollapsed(!collapsed())}
          >
            <IconChevron size={11} />
          </button>
          <span class="props__label">属性</span>
          <span class="props__hint">front-matter</span>
          <span class="props__state">{isDraft() ? t("props.draft") : t("props.published")}</span>
        </header>

        <Show when={!collapsed()}>
          <div class="props__body">
            <input
              class="props__title"
              value={value("title")}
              placeholder={t("props.untitled")}
              onInput={(event) => write("title", event.currentTarget.value)}
            />
            <FieldGrid value={value} list={list} write={write} isDraft={isDraft} />
          </div>
        </Show>
      </section>
    </Show>
  );
}
