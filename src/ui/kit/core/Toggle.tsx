/** 开关。RFC-0010 §3.2
 *
 *  几何沿用原来的 .switch（34×19，拇指 15），只把状态与过渡收到组件层：
 *  原来设置页和图谱面板各写了一个 Toggle，行为还不一样。
 */

export interface ToggleProps {
  on: boolean;
  onChange: (next: boolean) => void;
  /** 无障碍名；外面已经用 Field 包了可见标签时可以不传 */
  label?: string;
  disabled?: boolean;
  class?: string;
}

export function Toggle(props: ToggleProps) {
  return (
    <button
      type="button"
      class={["ui-hit", "ui-switch", props.on ? "is-on" : "", props.class]
        .filter(Boolean)
        .join(" ")}
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.on)}
    />
  );
}
