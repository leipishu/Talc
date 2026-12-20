import type { JSX } from "solid-js";

type Props = { size?: number };

/** 格式栏专用图标：和 ui/icons 同一套描边语言（16 格、1.5 描边、圆头圆角），
 *  单独成文件只是为了不让 ui/icons 越过行数上限。 */
function svg(props: Props, children: JSX.Element): JSX.Element {
  const s = props.size ?? 16;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** 代码块：一个带边框的块，里面放尖括号——与行内代码的 <> 区分开。 */
export const IconCodeBlock = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="2.2" />
      <path d="M6.4 6.4L4.6 8l1.8 1.6M9.6 6.4L11.4 8l-1.8 1.6" />
    </>,
  );

/** 脚注：正文基线上方一个上标 1。 */
export const IconFootnote = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.6 12.6h10.8" />
      <path d="M9.2 3.4l1.4-.8v4.6M8.4 7.2h3.2" />
    </>,
  );

/** 双链：双层方括号 [[ ]]，和正文里写出来的语法一致。 */
export const IconWiki = (p: Props) =>
  svg(
    p,
    <>
      <path d="M5.6 3.4H3.4v9.2h2.2M10.4 3.4h2.2v9.2h-2.2" />
      <path d="M8 5.2H6.6v5.6H8M8 5.2h1.4v5.6H8" />
    </>,
  );

/** 公式：手画一个 Σ，不再依赖字体里的希腊字母（不同字体高矮不一）。 */
export const IconMath = (p: Props) => svg(p, <path d="M11.8 4.4H4.6l4 3.6-4 3.6h7.2" />);

/** 图表：上一下二的节点连线，一眼看出是流程图。 */
export const IconMermaid = (p: Props) =>
  svg(
    p,
    <>
      <rect x="5.8" y="2.4" width="4.4" height="3.2" rx="1" />
      <rect x="2" y="10.4" width="4.4" height="3.2" rx="1" />
      <rect x="9.6" y="10.4" width="4.4" height="3.2" rx="1" />
      <path d="M8 5.6v2.4M8 8H4.2v2.4M8 8h3.8v2.4" />
    </>,
  );

/** 白板：画框里一笔随手画的线。 */
export const IconCanvas = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2" y="2.8" width="12" height="10.4" rx="2.2" />
      <path d="M4.6 10.2c1.4-3.2 2.8-4.6 3.8-3.8.9.7.2 3.2 2.2 3 .8-.1 1.4-.6 1.8-1.2" />
    </>,
  );

/** 拖动把手：两列三行的六个点 */
export const IconGrip = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="5.4" cy="3.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.6" cy="3.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="5.4" cy="8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.6" cy="8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="5.4" cy="12.4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.6" cy="12.4" r="1.1" fill="currentColor" stroke="none" />
    </>,
  );

/** 容器提示块入口：圆角框里排两行小点，暗示 VitePress 的 ::: 容器。 */
export const IconContainer = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2" y="2.8" width="12" height="10.4" rx="2.2" />
      <path d="M4.8 6.4h.01M4.8 9.6h.01M7 6.4h.01M7 9.6h.01M9.2 6.4h.01M9.2 9.6h.01" />
    </>,
  );

/** 提示块入口：带感叹号的对话框，与 GitHub 提示块标题同形。 */
export const IconCallout = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.4 2.8h11.2a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1-1.2 1.2H7.4l-2.6 2.2v-2.2H2.4A1.2 1.2 0 0 1 1.2 10.4V4A1.2 1.2 0 0 1 2.4 2.8Z" />
      <path d="M8 5.2v2.6M8 9.8h.01" />
    </>,
  );

/** GitHub 链接入口：描边的章鱼猫剪影，和格式栏其余图标同一套笔触。
 *  下拉指示用小箭头另画，图标本体只表意"GitHub"。 */
export const IconGitHub = (p: Props) =>
  svg(
    p,
    <>
      <path d="M8 1.4a6.6 6.6 0 0 0-2.1 12.9c.3.1.4-.1.4-.3v-1.1c-1.8.4-2.2-.9-2.2-.9-.3-.7-.7-.9-.7-.9-.6-.4 0-.4 0-.4.6 0 1 .6 1 .6.6 1 1.5.7 1.9.5.1-.4.2-.7.4-.9-1.3-.1-2.7-.7-2.7-3 0-.7.2-1.2.6-1.6-.1-.1-.3-.6 0-1.3 0 0 .5-.1 1.6.6a5.6 5.6 0 0 1 2.9 0c1.1-.7 1.6-.6 1.6-.6.3.7.1 1.2 0 1.3.4.4.6.9.6 1.6 0 2.3-1.4 2.9-2.7 3 .2.2.4.6.4 1.2v1.7c0 .2.1.4.4.3A6.6 6.6 0 0 0 8 1.4z" />
    </>,
  );
