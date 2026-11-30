import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Component } from "solid-js";
import { activeView } from "../../app/modes/store";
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
    { action: "h1", title: "一级标题", label: "H1" },
    { action: "h2", title: "二级标题", label: "H2" },
    { action: "h3", title: "三级标题", label: "H3" },
  ],
  [
    { action: "bold", title: "粗体 Ctrl+B", label: "B" },
    { action: "italic", title: "斜体 Ctrl+I", label: "I" },
    { action: "strike", title: "删除线", label: "S" },
    { action: "code", title: "行内代码", icon: IconCode },
  ],
  [
    { action: "quote", title: "引用", icon: IconQuote },
    { action: "bullet", title: "无序列表", icon: IconListUl },
    { action: "ordered", title: "有序列表", icon: IconListOl },
    { action: "task", title: "任务列表", icon: IconTask },
  ],
  [
    { action: "codeblock", title: "代码块", label: "```" },
    { action: "table", title: "表格", icon: IconTable },
    { action: "link", title: "链接", icon: IconLinks },
    { action: "rule", title: "分隔线", icon: IconRule },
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
                    {(icon) => <Dynamic component={icon()} size={14} />}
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
