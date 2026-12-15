import type { JSX } from "solid-js";

/** 导出图标：一个向下出纸的箭头。
 *
 *  单独成文件而不是塞进 `ui/icons.tsx`：那个文件已经在 300 行的上限上，
 *  再加一个图标就会越线（ESLint max-lines）。 */

export function IconExport(props: { size?: number }) {
  const size = props.size ?? 16;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.4v7.2M5.2 6.8L8 9.6l2.8-2.8" />
      <path d="M2.8 11.2v1.4a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-1.4" />
    </svg>
  );
}

/** 导出格式图标：都是自己画的通用文档轮廓，不引用各家的品牌标志。 */
function FormatIcon(props: { size?: number; children: JSX.Element }) {
  const s = props.size ?? 24;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  );
}

export function IconFormatMd(props: { size?: number }) {
  return (
    <FormatIcon size={props.size}>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
      <path d="M9.2 11.5v6M14.8 11.5v6M8 14h8M8 16.5h8" />
    </FormatIcon>
  );
}

export function IconFormatHtml(props: { size?: number }) {
  return (
    <FormatIcon size={props.size}>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
      <path d="M10 12l-2 2.5 2 2.5M14 12l2 2.5-2 2.5M13.2 11l-2.4 7" />
    </FormatIcon>
  );
}

export function IconFormatWord(props: { size?: number }) {
  return (
    <FormatIcon size={props.size}>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
      <path d="M8 11.5l1.4 6 2.6-4.5 2.6 4.5 1.4-6" />
    </FormatIcon>
  );
}

export function IconFormatPdf(props: { size?: number }) {
  return (
    <FormatIcon size={props.size}>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
      <text
        x="12"
        y="17.4"
        text-anchor="middle"
        font-size="6.2"
        font-weight="700"
        font-family="system-ui, sans-serif"
        fill="currentColor"
        stroke="none"
      >
        PDF
      </text>
    </FormatIcon>
  );
}
