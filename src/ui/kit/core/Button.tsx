import type { JSX } from "solid-js";

/** 按钮。RFC-0010 §3.2
 *
 *  一个组件吃掉原来三套实现，映射是 1:1 的：
 *    .btn                 → <Button size="sm">
 *    .btn--ghost          → <Button size="sm" appearance="ghost">
 *    .btn--primary        → <Button size="sm" tone="accent">
 *    .nbtn                → <Button>
 *    .nbtn--tiny          → <Button size="sm">
 *    .nbtn--primary       → <Button tone="accent">
 *
 *  外观（appearance）× 语气（tone）× 尺寸（size）。不再靠拼类名区分，
 *  也就不存在"两个面板各长一套"的问题。
 *
 *  按下/禁用/选中来自 .ui-hit（kit.css），这里只给外观。
 */

export type ButtonAppearance = "solid" | "soft" | "ghost" | "bare";
export type ButtonTone = "neutral" | "accent" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  appearance?: ButtonAppearance;
  tone?: ButtonTone;
  size?: ButtonSize;
  /** 前置图标；没有文字时请改用 IconButton（它带 aria-label） */
  icon?: JSX.Element;
  type?: "button" | "submit";
  disabled?: boolean;
  /** 开关式按钮（"替换"这类可切换的动作）：底色水洗 + aria-pressed */
  on?: boolean;
  /** 无障碍名。按钮里只有图标或符号时必填 */
  label?: string;
  title?: string;
  class?: string;
  onClick?: (event: MouseEvent) => void;
  /** 格式栏这类地方要在 mousedown 上 preventDefault，否则编辑器丢选区 */
  onMouseDown?: (event: MouseEvent) => void;
  children?: JSX.Element;
}

export function Button(props: ButtonProps) {
  const cls = (): string =>
    [
      "ui-hit",
      "ui-btn",
      `is-${props.appearance ?? "solid"}`,
      `is-${props.tone ?? "neutral"}`,
      `is-${props.size ?? "md"}`,
      props.on ? "is-on" : "",
      props.class,
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <button
      type={props.type ?? "button"}
      class={cls()}
      aria-label={props.label}
      aria-pressed={props.on}
      disabled={props.disabled}
      title={props.title}
      onClick={(event) => props.onClick?.(event)}
      onMouseDown={(event) => props.onMouseDown?.(event)}
    >
      {props.icon}
      {props.children}
    </button>
  );
}
