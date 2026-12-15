import { createSignal, onCleanup, onMount } from "solid-js";
import type { JSX } from "solid-js";

/** 复制到剪贴板：不可用时静默失败，不打断写作。 */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败
  }
}

/** `on` 表示选区已经带着这个格式：菜单项染强调色，点下去是剥离。 */
export function Item(props: { label: string; danger?: boolean; on?: boolean; run: () => void }) {
  return (
    <button
      class="ctx__item"
      classList={{ "is-danger": props.danger, "is-on": props.on }}
      // 别让菜单项抢焦点：表格单元格里的选区要靠它活着，抢走就会先触发一次写回
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => props.run()}
    >
      {props.label}
    </button>
  );
}

/** 分节标题：复用 `.ctx__title` 的样式（小字 + 下边线），不新增类名。 */
export function Section(props: { title: string }) {
  return <div class="ctx__title">{props.title}</div>;
}

/** 菜单外壳：先按点击点摆一次，再按实测尺寸摆一次，顶出视口就整体推回来。
 *
 *  旧版用固定 200px 猜高度，选中文本后那份长菜单会从下边缘穿出去。量尺寸用
 *  offsetWidth/Height（不含 transform），所以推回来这件事不会自己触发第二轮。 */
export function MenuShell(props: {
  x: number;
  y: number;
  attach?: (el: HTMLDivElement) => void;
  children: JSX.Element;
}) {
  const [shift, setShift] = createSignal({ x: 0, y: 0 });
  let el: HTMLDivElement | undefined;

  const measure = () => {
    if (!el) return;
    const dx = Math.min(0, window.innerWidth - 8 - (props.x + el.offsetWidth));
    const dy = Math.min(0, window.innerHeight - 8 - (props.y + el.offsetHeight));
    setShift({ x: Math.max(dx, 8 - props.x), y: Math.max(dy, 8 - props.y) });
  };

  onMount(() => {
    measure();
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div
      ref={(node) => {
        el = node;
        props.attach?.(node);
      }}
      class="ctx"
      style={{
        left: `${props.x}px`,
        top: `${props.y}px`,
        transform: `translate(${shift().x}px, ${shift().y}px)`,
        "max-height": "calc(100vh - 16px)",
        overflow: "auto",
      }}
      onClick={(event) => event.stopPropagation()}
    >
      {props.children}
    </div>
  );
}
