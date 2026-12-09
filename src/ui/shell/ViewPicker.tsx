import { Show, createSignal } from "solid-js";
import type { Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { ViewMode } from "../../app/modes/types";
import { t } from "../../i18n";
import { IconCode, IconEye, IconHalf } from "../icons";
import { TabMenu } from "./TabMenu";
import type { TabMenuItem } from "./TabMenu";

/** 一档一个图标：按钮上只有图标，它就是"现在是哪一档"的全部信息。
 *  源码是尖括号，混合是半填的方块（排版生效、标记还在），直观是眼睛。 */
const ICONS: Record<ViewMode, Component<{ size?: number }>> = {
  source: IconCode,
  hybrid: IconHalf,
  wysiwyg: IconEye,
};

/** 一栏的视图开关：一个图标按钮 + 三选一菜单。
 *
 *  不做成三段控件：标签条里已经有标签、分屏、新建、关闭，再塞三段会把这一行
 *  压成工具栏。图标显示当前档位，点开才是三选一，条上只占一个按钮的宽度。 */
export function ViewPicker(props: {
  value: ViewMode;
  options: readonly { id: ViewMode; label: string }[];
  onPick: (view: ViewMode) => void;
  /** 按钮的说明，默认"这一栏的视图"；笔记模式传自己的说法 */
  label?: string;
  /** 按钮外观：博客的标签条用 .tabstrip__add，笔记那排图标用 .ui-icon-btn。
   *  两边标签条不是一套按钮，控件本身只负责"图标 + 菜单"这件事。 */
  class?: string;
}) {
  const [menu, setMenu] = createSignal<{ x: number; y: number } | null>(null);
  const label = () => `${props.label ?? t("view.pane")} · ${t(`mode.${props.value}`)}`;

  const items = (): TabMenuItem[] =>
    props.options.map((option) => ({
      label: option.label,
      on: option.id === props.value,
      run: () => props.onPick(option.id),
    }));

  return (
    <>
      <button
        class={props.class ?? "tabstrip__add"}
        title={label()}
        aria-label={label()}
        aria-haspopup="menu"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          // 贴着按钮右下角展开；菜单自己会在贴边时翻到另一侧
          setMenu({ x: rect.right, y: rect.bottom + 4 });
        }}
      >
        <Dynamic component={ICONS[props.value]} size={13} />
      </button>
      <Show when={menu()}>
        {(pos) => (
          <TabMenu
            x={pos().x}
            y={pos().y}
            title={props.label ?? t("view.pane")}
            items={items()}
            onDone={() => setMenu(null)}
          />
        )}
      </Show>
    </>
  );
}
