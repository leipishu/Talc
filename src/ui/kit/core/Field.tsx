import type { JSX } from "solid-js";

/** 表单行：左边标签（可带一行说明），右边控件。RFC-0010 §3.2
 *
 *  原来这套结构写在 ui/settings/controls.tsx 里，只有设置页能用；
 *  现在提到组件层，笔记的模板弹窗、日记设置、发布面板都能复用。
 */

export interface FieldProps {
  label: string;
  /** 标签下面的一行小字，解释这个开关到底改了什么 */
  hint?: string;
  /** 控件的排布：横排（默认）或竖排（长文本、多按钮） */
  stack?: boolean;
  class?: string;
  children: JSX.Element;
}

export function Field(props: FieldProps) {
  return (
    <div class={["ui-field", props.stack ? "is-stack" : "", props.class].filter(Boolean).join(" ")}>
      <div class="ui-field__label">
        <span>{props.label}</span>
        {props.hint ? <em>{props.hint}</em> : null}
      </div>
      <div class="ui-field__control">{props.children}</div>
    </div>
  );
}
