import { For } from "solid-js";
import { useDismiss } from "../dismiss";

export interface TabMenuItem {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  /** 当前取值（视图档位这类"三选一"菜单用）：染强调色，说明点别的会换掉它 */
  on?: boolean;
  run: () => void;
}

/** 标签的右键菜单。外观与位置沿用全局的 `.ctx`，内容由各自的模式给：
 *  博客拦脏标签、笔记自动保存，两边"关闭"的语义并不一样，不能在这里写死。
 *
 *  没有并进 `shell/ContextMenu`：那个组件在主入口，一旦 import 笔记的会话
 *  就会把整棵布局树拖进启动包。 */
export function TabMenu(props: {
  x: number;
  y: number;
  title: string;
  items: TabMenuItem[];
  onDone: () => void;
}) {
  let root: HTMLDivElement | undefined;
  // 点别处、Esc、窗口失焦都收起。用捕获阶段的 pointerdown，标签条上的
  // stopPropagation 拦不住它。
  useDismiss(() => props.onDone(), { keep: () => [root] });

  const edge = () => {
    const flipX = props.x > window.innerWidth - 210 ? "-100%" : "0";
    const flipY = props.y > window.innerHeight - 200 ? "-100%" : "0";
    return `translate(${flipX}, ${flipY})`;
  };

  return (
    <div
      ref={(el) => (root = el)}
      class="ctx"
      style={{ left: `${props.x}px`, top: `${props.y}px`, transform: edge() }}
      onClick={(event) => event.stopPropagation()}
    >
      <div class="ctx__title">{props.title}</div>
      <For each={props.items}>
        {(item) => (
          <button
            class="ctx__item"
            classList={{ "is-danger": item.danger, "is-on": item.on }}
            disabled={item.disabled}
            onClick={() => {
              item.run();
              props.onDone();
            }}
          >
            {item.label}
          </button>
        )}
      </For>
    </div>
  );
}
