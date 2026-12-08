import type { JSX } from "solid-js";

/** 图标按钮。RFC-0010 §3.2
 *
 *  吃掉 .icon-btn（28）/ .rail__btn（32）/ .toolbar__btn（30）三套。
 *  label 必填：图标按钮没有可见文字，读屏与 tooltip 都靠它。
 */

export interface IconButtonProps {
  /** 无障碍名，同时作为默认 title */
  label: string;
  /** 图标。也可以直接写成子节点，两者等价 */
  icon?: JSX.Element;
  size?: "sm" | "md" | "lg";
  /** 选中态：底色 accent-soft、图标染强调色 */
  on?: boolean;
  disabled?: boolean;
  title?: string;
  class?: string;
  /** 新手引导的锚点，渲染成 data-tour（Tour 按它定位） */
  tour?: string;
  onClick?: (event: MouseEvent) => void;
  children?: JSX.Element;
}

export function IconButton(props: IconButtonProps) {
  const cls = (): string =>
    ["ui-hit", "ui-icon-btn", `is-${props.size ?? "md"}`, props.on ? "is-on" : "", props.class]
      .filter(Boolean)
      .join(" ");

  return (
    <button
      type="button"
      class={cls()}
      aria-label={props.label}
      aria-pressed={props.on}
      title={props.title ?? props.label}
      data-tour={props.tour}
      disabled={props.disabled}
      onClick={(event) => props.onClick?.(event)}
    >
      {props.icon}
      {props.children}
    </button>
  );
}
