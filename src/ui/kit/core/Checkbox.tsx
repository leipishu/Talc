import type { JSX } from "solid-js";

/** 通用勾选框：复用 Markdown 任务列表的方框（`.cm-task`）视觉，保持全应用一致。
 *
 *  `interactive={false}` 时只画方框、不接管点击与键盘——用在整行可点的列表项或按钮里，
 *  由外层元素承担 `role="checkbox"` 与切换逻辑，避免嵌套两层可交互控件。 */
export interface CheckboxProps {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  interactive?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
  onChange?: (checked: boolean) => void;
}

export function Checkbox(props: CheckboxProps) {
  const interactive = () => props.interactive !== false;
  const toggle = () => {
    if (!props.disabled) props.onChange?.(!props.checked);
  };
  const cls = () =>
    ["cm-task", props.checked ? "is-done" : "", props.class].filter(Boolean).join(" ");
  const style = (): JSX.CSSProperties => ({
    flex: "none",
    "margin-right": "0",
    ...(props.disabled ? { opacity: 0.45, cursor: "not-allowed" } : {}),
    ...props.style,
  });
  return (
    <span
      class={cls()}
      style={style()}
      role={interactive() ? "checkbox" : undefined}
      aria-checked={interactive() ? props.checked : undefined}
      aria-label={interactive() ? props.label : undefined}
      aria-hidden={interactive() ? undefined : true}
      aria-disabled={props.disabled}
      tabIndex={interactive() && !props.disabled ? 0 : undefined}
      onClick={
        interactive()
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              toggle();
            }
          : undefined
      }
      onKeyDown={
        interactive()
          ? (event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              toggle();
            }
          : undefined
      }
    />
  );
}
