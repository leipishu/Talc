/** GitHub 提示块的共享元数据：类型、标题文案、Octicon 路径。
 *  编辑器、预览与复制共用同一份，避免三处各画一套图标与标签。 */

export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";

export type CalloutLabels = Record<CalloutKind, string>;

/** 预览渲染可同时接收 GitHub 提示块与 VitePress 容器的标题文案。 */
export type RenderLabels = Partial<CalloutLabels> & Partial<Record<string, string>>;

export const CALLOUT_KINDS: CalloutKind[] = ["note", "tip", "important", "warning", "caution"];

export interface CalloutMarker {
  kind: CalloutKind;
  /** 行内 `[` 的偏移 */
  start: number;
  /** 行内 `]` 之后的偏移（只含标记本身） */
  end: number;
  /** 标记连同其后空白之后的偏移（隐藏首行标记时用） */
  fullEnd: number;
}

/** 识别引用块首行的 `> [!KIND]`。返回的偏移相对行首，调用方再加 line.from。 */
export function calloutMarker(line: string): CalloutMarker | null {
  const match = /^\s{0,3}>\s*(\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\])\s*/i.exec(line);
  if (!match) return null;
  const kind = match[2].toLowerCase();
  if (!isCalloutKind(kind)) return null;
  const start = match[0].indexOf("[");
  return { kind, start, end: start + match[1].length, fullEnd: match[0].length };
}

/** 没有外部文案时的默认标签（中文，与既有预览样式保持一致）。 */
export const DEFAULT_CALLOUT_LABELS: CalloutLabels = {
  note: "备注",
  tip: "提示",
  important: "重要",
  warning: "警告",
  caution: "危险",
};

/** GitHub Octicons 16px 路径：info / light-bulb / report / alert / stop。 */
export const CALLOUT_ICON_PATHS: Record<CalloutKind, string> = {
  note:
    "M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z" +
    "M6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75Z" +
    "M8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  tip:
    "M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.49" +
    "a.75.75 0 0 1-1.484.211c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32" +
    "C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259" +
    "-.095.115-.184.22-.268.319-.207.245-.383.453-.541.681-.208.3-.33.565-.37.847a.751.751 0 0 1-1.485-.212" +
    "c.084-.593.337-1.078.621-1.489.203-.292.45-.584.673-.848.075-.088.147-.173.213-.253.561-.679.985-1.32.985-2.304 " +
    "0-2.06-1.637-3.75-4-3.75ZM5.75 12h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM6 15.25a.75.75 0 0 1 .75-.75h2.5" +
    "a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z",
  important:
    "M1.75 1h12.5c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 13H8.061l-2.574 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75" +
    "A1.75 1.75 0 0 1 0 11.25v-8.5C0 1.784.784 1 1.75 1ZM1.5 2.75v8.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72" +
    "a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-8.5a.25.25 0 0 0-.25-.25H1.75a.25.25 0 0 0-.25.25Z" +
    "M8.75 3.75v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  warning:
    "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707" +
    "a.25.25 0 0 0-.446 0L1.716 13.13a.25.25 0 0 0 .22.37h12.128a.25.25 0 0 0 .22-.37ZM8 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0" +
    "v-3.5A.75.75 0 0 1 8 5Zm0 7.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  caution:
    "M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25" +
    "A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38" +
    "l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 " +
    "1 1 0 0 1 0 2Z",
};

export function isCalloutKind(value: string): value is CalloutKind {
  return value in CALLOUT_ICON_PATHS;
}

/** 内联 SVG：填充色跟随 currentColor，编辑器与预览各自从父级拿 --callout。 */
export function calloutIconHtml(kind: CalloutKind): string {
  return (
    `<svg class="octicon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" ` +
    `fill="currentColor" style="display:block;flex:none">` +
    `<path fill-rule="evenodd" d="${CALLOUT_ICON_PATHS[kind]}"></path></svg>`
  );
}
