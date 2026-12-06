import { For, onCleanup, onMount } from "solid-js";

export interface TabMenuItem {
  label: string;
  danger?: boolean;
  disabled?: boolean;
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
  onMount(() => {
    const close = () => props.onDone();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onDone();
    };
    // 右键那一下之后紧跟的 click 不该立刻关掉菜单，挪到下一拍再挂监听
    const timer = window.setTimeout(() => {
      window.addEventListener("click", close);
      window.addEventListener("contextmenu", close);
      window.addEventListener("keydown", key);
    }, 0);
    onCleanup(() => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
      window.removeEventListener("keydown", key);
    });
  });

  const edge = () => {
    const flipX = props.x > window.innerWidth - 210 ? "-100%" : "0";
    const flipY = props.y > window.innerHeight - 200 ? "-100%" : "0";
    return `translate(${flipX}, ${flipY})`;
  };

  return (
    <div
      class="ctx"
      style={{ left: `${props.x}px`, top: `${props.y}px`, transform: edge() }}
      onClick={(event) => event.stopPropagation()}
    >
      <div class="ctx__title">{props.title}</div>
      <For each={props.items}>
        {(item) => (
          <button
            class="ctx__item"
            classList={{ "is-danger": item.danger }}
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
