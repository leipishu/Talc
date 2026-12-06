import { For } from "solid-js";
import { Portal } from "solid-js/web";
import { useDismiss } from "../../ui/dismiss";

export interface MenuItem {
  label: string;
  danger?: boolean;
  run: () => void;
}

/** 文件树与图谱共用的右键菜单。用的是全局 `.ctx` 那套样式，但自己管开关——
 *  全局菜单挂在博客的会话上（重命名/删除都走 blog store），笔记不能借用。
 *
 *  收起逻辑挂在这里而不是调用方：图谱那边此前只在自己身上收，点空白处菜单
 *  会一直挂着。捕获阶段的 pointerdown 也不会被文件行的 stopPropagation 拦掉。 */
export function TreeMenu(props: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  let root: HTMLDivElement | undefined;
  useDismiss(() => props.onClose(), { keep: () => [root] });

  const flip = (): string => {
    const fx = props.x > window.innerWidth - 220 ? "-100%" : "0";
    const fy = props.y > window.innerHeight - 220 ? "-100%" : "0";
    return `translate(${fx}, ${fy})`;
  };

  // 挂到 body 上：侧栏是 `contain: layout paint` + `overflow: hidden`，
  // 菜单留在里面会被裁掉，还会被文件行盖住。
  return (
    <Portal>
      <div
        ref={(el) => (root = el)}
        class="ctx"
        style={{ left: `${props.x}px`, top: `${props.y}px`, transform: flip() }}
        onClick={(event) => event.stopPropagation()}
        role="menu"
      >
        <For each={props.items}>
          {(item) => (
            <button
              class="ctx__item"
              classList={{ "is-danger": item.danger === true }}
              role="menuitem"
              onClick={() => {
                item.run();
                props.onClose();
              }}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}
