import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { t } from "../../i18n";
import { openCustomMenu } from "../shell/menu";
import { loadMathLive, stripPlaceholders, type MathFieldElementRef } from "./mathLive";

/** 建字段并把输入、焦点接出来。程序化赋值不会触发 input，
 *  所以这里不需要"正在写入"的开关。 */
function buildField(
  value: string,
  label: string,
  emit: (next: string) => void,
  setEmpty: (value: boolean) => void,
): MathFieldElementRef {
  const element = document.createElement("math-field") as MathFieldElementRef;
  element.setAttribute("aria-label", label);
  // 桌面端不弹虚拟键盘；声音与字体都走本地，不访问网络
  element.mathVirtualKeyboardPolicy = "manual";
  element.smartFence = true;
  element.smartSuperscript = true;
  element.value = value;
  element.addEventListener("input", () => {
    const next = stripPlaceholders(element.value);
    setEmpty(next.trim() === "");
    emit(next);
  });

  // 右击不再弹 MathLive 自带的英文菜单，改用应用统一的那一份
  element.addEventListener(
    "contextmenu",
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCustomMenu({
        x: event.clientX,
        y: event.clientY,
        title: t("ext.math.source"),
        items: [
          { label: t("ctx.cut"), run: () => void element.executeCommand("cutToClipboard") },
          { label: t("ctx.copy"), run: () => void element.executeCommand("copyToClipboard") },
          { label: t("ctx.paste"), run: () => void element.executeCommand("pasteFromClipboard") },
          { label: t("ctx.selectAll"), run: () => void element.executeCommand("selectAll") },
          {
            label: t("ctx.clear"),
            danger: true,
            run: () => {
              element.executeCommand("selectAll");
              element.insert("");
            },
          },
        ],
      });
    },
    { capture: true },
  );
  return element;
}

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
  const [empty, setEmpty] = createSignal(props.value.trim() === "");
  let host: HTMLDivElement | undefined;
  let field: MathFieldElementRef | null = null;

  onMount(() => {
    void loadMathLive()
      .then(() => {
        if (!host) return;
        const element = buildField(props.value, props.label, props.onInput, setEmpty);
        host.appendChild(element);
        field = element;
        props.onField?.(element);
        element.focus();
      })
      .catch(() => setFailed(true));
  });

  createEffect(() => {
    const next = props.value;
    setEmpty(next.trim() === "");
    if (field && stripPlaceholders(field.value) !== next) field.value = next;
  });

  onCleanup(() => {
    field?.remove();
    field = null;
    props.onField?.(null);
  });

  return (
    <div class="ext-mathfield">
      {/* 自己的占位：MathLive 的 placeholder 会整段选中，进弹窗就是一片蓝 */}
      <Show when={empty()}>
        <span class="ext-mathfield__ph">{t("ext.math.placeholder")}</span>
      </Show>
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
