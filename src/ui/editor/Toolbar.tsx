import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Component } from "solid-js";
import { activeView } from "../../app/modes/store";
import { t } from "../../i18n";
import { runFormat, type FormatAction } from "../../editor/format";
import {
  IconCode,
  IconLinks,
  IconListOl,
  IconListUl,
  IconQuote,
  IconRule,
  IconTable,
  IconTask,
} from "../icons";

interface Item {
  action: FormatAction;
  title: string;
  label?: string;
  icon?: Component<{ size?: number }>;
}

const GROUPS: Item[][] = [
  [
    { action: "h1", title: t("fmt.h1"), label: "H1" },
    { action: "h2", title: t("fmt.h2"), label: "H2" },
    { action: "h3", title: t("fmt.h3"), label: "H3" },
  ],
  [
    { action: "bold", title: t("fmt.bold"), label: "B" },
    { action: "italic", title: t("fmt.italic"), label: "I" },
    { action: "strike", title: t("fmt.strike"), label: "S" },
    { action: "code", title: t("fmt.code"), icon: IconCode },
  ],
  [
    { action: "quote", title: t("fmt.quote"), icon: IconQuote },
    { action: "bullet", title: t("fmt.bullet"), icon: IconListUl },
    { action: "ordered", title: t("fmt.ordered"), icon: IconListOl },
    { action: "task", title: t("fmt.task"), icon: IconTask },
  ],
  [
    { action: "codeblock", title: t("fmt.codeblock"), label: "```" },
    { action: "table", title: t("fmt.table"), icon: IconTable },
    { action: "link", title: t("fmt.link"), icon: IconLinks },
    { action: "rule", title: t("fmt.rule"), icon: IconRule },
  ],
];

/** 所见即所得模式的格式栏。按钮不抢焦点，选区不会丢。 */
export function Toolbar() {
  return (
    <div class="toolbar" role="toolbar" aria-label="格式">
      <For each={GROUPS}>
        {(group) => (
          <div class="toolbar__group">
            <For each={group}>
              {(item) => (
                <button
                  class="toolbar__btn"
                  title={item.title}
                  aria-label={item.title}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runFormat(activeView(), item.action)}
                >
                  <Show
                    when={item.icon}
                    fallback={<span class="toolbar__label">{item.label}</span>}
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
