import { For } from "solid-js";

/** 分段控件。RFC-0010 §3.2
 *
 *  从 ui/settings/controls.tsx 提到组件层——它原来只服务设置页，
 *  而设置页之外还有三处"三选一"是各自拿按钮拼的（博客顶栏、笔记顶栏、Git diff）。
 *
 *  role="tablist" 用于"切换当前视图"，role="group"（默认）用于"选一个值"。
 *  两者的语义不同：前者是同一块内容的另一种看法，后者是表单里的一项。
 */

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  /** null 表示"这几处取值不一致"：一个都不点亮，也不假装选中了某一档。
   *  分屏顶栏改的是所有窗格，两栏各是一档时只能这么表达。 */
  value: T | null;
  options: SegmentedOption<T>[];
  onPick: (id: T) => void;
  /** 整组的分段名，读屏用 */
  label?: string;
  /** 悬停说明。顶栏那一组要在"全部窗格 / 各栏不同"之间切换文案，只能走属性 */
  title?: string;
  role?: "group" | "tablist";
  /** sm 用于面板标题栏这类紧凑位置（比最小控件再矮 4px） */
  size?: "sm" | "md";
  class?: string;
}

export function Segmented<T extends string>(props: SegmentedProps<T>) {
  const isTabs = (): boolean => props.role === "tablist";

  return (
    <div
      class={["ui-seg", props.size === "sm" ? "is-sm" : "", props.class].filter(Boolean).join(" ")}
      role={props.role ?? "group"}
      aria-label={props.label}
      title={props.title}
      data-mixed={props.value === null ? "" : undefined}
    >
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            class="ui-hit ui-seg__item"
            classList={{ "is-on": props.value === option.id }}
            role={isTabs() ? "tab" : undefined}
            aria-selected={isTabs() ? props.value === option.id : undefined}
            aria-pressed={isTabs() ? undefined : props.value === option.id}
            onClick={() => props.onPick(option.id)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  );
}
