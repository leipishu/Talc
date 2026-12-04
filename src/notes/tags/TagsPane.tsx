import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { TagNode } from "../../ipc/notes";
import * as api from "../index/api";
import { useIndexData } from "../index/resource";
import { searchFor } from "../search/seed";

const EMPTY: TagNode[] = [];

/** 一个标签节点：自己一行，子标签缩进。
 *  计数含子标签——`项目` 的 3 表示"带 `项目` 或 `项目/xxx` 的笔记有 3 篇"。 */
function Node(props: { node: TagNode; path: string }) {
  const [open, setOpen] = createSignal(true);
  const full = () => (props.path ? `${props.path}/${props.node.name}` : props.node.name);

  return (
    <>
      <div class="ntag">
        <button
          class="ntag__chev"
          classList={{ "is-open": open() }}
          aria-label={open() ? t("notes.tags.collapse") : t("notes.tags.expand")}
          onClick={() => setOpen((value) => !value)}
        >
          <Show when={props.node.children.length > 0} fallback={<span class="ntag__dot" />}>
            ▸
          </Show>
        </button>
        <button class="ntag__name" title={`#${full()}`} onClick={() => searchFor(`tag:#${full()}`)}>
          {props.node.name}
        </button>
        <span class="ntag__count">{props.node.count}</span>
      </div>

      <Show when={open()}>
        <For each={props.node.children}>{(child) => <Node node={child} path={full()} />}</For>
      </Show>
    </>
  );
}

export function TagsPane() {
  const tags = useIndexData(
    () => "tags",
    (root) => api.tags(root),
    EMPTY,
  );

  return (
    <div class="npane">
      <Show when={tags().length > 0} fallback={<p class="npane__empty">{t("notes.tags.empty")}</p>}>
        <For each={tags()}>{(node) => <Node node={node} path="" />}</For>
      </Show>
    </div>
  );
}
