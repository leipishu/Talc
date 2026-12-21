import type { JSX } from "solid-js";

/** 单行输入框。RFC-0010 §3.2
 *
 *  吃掉面板里那一批长得几乎一样、却各写一遍的输入框：
 *  .sheet__input / .nnew__input / .props__input / .nsearch__input /
 *  .nprop__key-input / .ngraph__input / .git-input / .bsearch__input /
 *  .art-new__input / .ext-input …
 *
 *  它们的差别只有高度（28 / 26）和宽度，宽度交给 class 覆盖，高度走 size。
 */

export interface InputProps {
  value?: string;
  placeholder?: string;
  size?: "sm" | "md";
  type?: "text" | "search" | "url" | "password" | "number";
  style?: JSX.CSSProperties;
  disabled?: boolean;
  spellcheck?: boolean;
  autofocus?: boolean;
  class?: string;
  /** 每敲一个字都会触发；需要"失焦才写回"的场合用 onChange */
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: FocusEvent) => void;
  ref?: (element: HTMLInputElement) => void;
  children?: JSX.Element;
}

export function Input(props: InputProps) {
  const cls = (): string =>
    ["ui-input", props.size === "sm" ? "is-sm" : "", props.class].filter(Boolean).join(" ");

  return (
    <input
      ref={(element) => props.ref?.(element)}
      type={props.type ?? "text"}
      class={cls()}
      style={props.style}
      value={props.value ?? ""}
      placeholder={props.placeholder ?? ""}
      disabled={props.disabled}
      spellcheck={props.spellcheck ?? false}
      autofocus={props.autofocus}
      onInput={(event) => props.onInput?.(event.currentTarget.value)}
      onChange={(event) => props.onChange?.(event.currentTarget.value)}
      onKeyDown={(event) => props.onKeyDown?.(event)}
      onFocus={(event) => props.onFocus?.(event)}
      onBlur={(event) => props.onBlur?.(event)}
    />
  );
}
