import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { t } from "../../i18n";
import { loadMathLive, stripPlaceholders, type MathFieldElementRef } from "./mathLive";

/** 所见即所得公式输入。敲 `/` 自动变分式、`^` `_` 变上下标、字母按数学变量排成斜体，
 *  这些行为 MathLive 自带，这里只负责挂载、同步值与失败兜底。
 *
 *  `value` 与字段之间是双向的：字段的 input 往外写，外面的变化（模板、符号、
 *  切到源码再切回来）往里写。比较时都先去掉 `\placeholder{}`，否则每敲一个
 *  空槽都会被判成"外部改动"，光标会被重置到末尾。 */
export function MathField(props: {
  value: string;
  onInput: (next: string) => void;
  onField?: (field: MathFieldElementRef | null) => void;
  label: string;
}) {
  const [failed, setFailed] = createSignal(false);
  let host: HTMLDivElement | undefined;
  let field: MathFieldElementRef | null = null;
  let applying = false;

  onMount(() => {
    void loadMathLive()
      .then(() => {
        if (!host) return;
        const element = document.createElement("math-field") as MathFieldElementRef;
        element.setAttribute("aria-label", props.label);
        // 桌面端不弹虚拟键盘；声音与字体都走本地，不访问网络
        element.mathVirtualKeyboardPolicy = "manual";
        element.smartFence = true;
        element.smartSuperscript = true;
        element.placeholder = `\\text{${t("ext.math.placeholder")}}`;
        element.value = props.value;
        element.addEventListener("input", () => {
          if (!field || applying) return;
          props.onInput(stripPlaceholders(field.value));
        });
        host.appendChild(element);
        field = element;
        props.onField?.(element);
        element.focus();
      })
      .catch(() => setFailed(true));
  });

  createEffect(() => {
    const next = props.value;
    if (!field || stripPlaceholders(field.value) === next) return;
    applying = true;
    field.value = next;
    applying = false;
  });

  onCleanup(() => {
    field?.remove();
    field = null;
    props.onField?.(null);
  });

  return (
    <div class="ext-mathfield">
      <div
        class="ext-mathfield__host"
        ref={(el) => {
          host = el;
        }}
      />
      <Show when={failed()}>
        <p class="ext-error">{t("ext.math.loadFailed")}</p>
      </Show>
    </div>
  );
}
