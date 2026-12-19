import type { JSX } from "solid-js";

type Props = { size?: number };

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

export const IconNote = (p: Props) => svg(p, <path d="M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3" />);

export const IconGlobe = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M2.4 8h11.2M8 2.4c1.9 1.8 1.9 9.4 0 11.2M8 2.4c-1.9 1.8-1.9 9.4 0 11.2" />
    </>,
  );

export const IconPen = (p: Props) =>
  svg(p, <path d="M3.5 12.5l7-7a1.9 1.9 0 0 1 2.7 2.7l-7 7-3.4.7z" />);

/** 调整尺寸：一条对角线加两个角。 */
export const IconResize = (p: Props) => svg(p, <path d="M4 12l8-8M8 4h4v4M4 8v4h4" />);

/** 图片：一个带山形的画框。 */
export const IconImage = (p: Props) =>
  svg(p, <path d="M2.5 3.5h11v9h-11zM4 10.5l2.5-2.5 2 2 1.5-1.5 2 2" />);

/** 卡片视图：四个方块。 */
export const IconGrid = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.6" y="2.6" width="4.4" height="4.4" rx="1" />
      <rect x="9" y="2.6" width="4.4" height="4.4" rx="1" />
      <rect x="2.6" y="9" width="4.4" height="4.4" rx="1" />
      <rect x="9" y="9" width="4.4" height="4.4" rx="1" />
    </>,
  );

export const IconList = (p: Props) => svg(p, <path d="M3 4.5h10M3 8h7M3 11.5h9" />);

export const IconSearch = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="7.2" cy="7.2" r="4.2" />
      <path d="M10.3 10.3l3.2 3.2" />
    </>,
  );

export const IconLinks = (p: Props) =>
  svg(
    p,
    <>
      <path d="M6.4 9.6l3.2-3.2" />
      <path d="M8.6 5l1-1a2.3 2.3 0 0 1 3.3 3.3l-1 1M7.4 11l-1 1a2.3 2.3 0 0 1-3.3-3.3l1-1" />
    </>,
  );

/** 图谱：三个节点连成一片，比"网络"那种地球图标更能说明"笔记之间的关系" */
export const IconGraph = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="3.6" r="1.7" />
      <circle cx="3.6" cy="12" r="1.7" />
      <circle cx="12.4" cy="12" r="1.7" />
      <path d="M6.7 4.9L4.7 10.4M9.3 4.9l2 5.5M5.3 12h5.4" />
    </>,
  );

/** 标签：一个带小孔的票签，和"井号标签"的心智对得上 */
export const IconTag = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.8 7.4V3.2h4.2l5.2 5.2-4.2 4.2z" />
      <circle cx="5.4" cy="5.4" r="0.9" />
    </>,
  );

/** 书签：书脊上那条折角 */
export const IconBookmark = (p: Props) => svg(p, <path d="M4.5 2.8h7v10.4L8 10.6l-3.5 2.6z" />);
/** 置顶星标：工作台只在已收藏的条目上点亮。 */
// prettier-ignore
export const IconStar = (p: Props) => svg(p, <path d="M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z" />);
export const IconPlus = (p: Props) => svg(p, <path d="M8 3.5v9M3.5 8h9" />);

export const IconFolder = (p: Props) => svg(p, <path d="M2.5 4.5h4l1.4 1.8h5.6v6.2h-11z" />);

/** 新建文件夹：文件夹 + 一个加号 */
export const IconFolderPlus = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.5 4.5h3.8l1.3 1.7h5.9v6.3h-11z" />
      <path d="M8 8.2v3.4M6.3 9.9h3.4" />
    </>,
  );

export const IconTrash = (p: Props) =>
  svg(
    p,
    <>
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.2h5.8l.6-8.2" />
      <path d="M6.8 7v3.4M9.2 7v3.4" />
    </>,
  );

export const IconSave = (p: Props) =>
  svg(
    p,
    <>
      <path d="M3 2.5h7.5L13 5v8.5H3z" />
      <path d="M5.5 2.5v3.2h4.2V2.5M5.5 10.5h5" />
    </>,
  );

export const IconGit = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="5" cy="4" r="1.6" />
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="11" cy="7" r="1.6" />
      <path d="M5 5.6v4.8M9.6 7.9c-2 .3-3.6 1.2-4.1 2.6" />
    </>,
  );

export const IconSun = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1" />
    </>,
  );

// prettier-ignore
export const IconMoon = (p: Props) => svg(p, <path d="M12.6 9.4A5.2 5.2 0 0 1 6.6 3.4 5.2 5.2 0 1 0 12.6 9.4Z" />);

export const IconBranch = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="5" cy="3.6" r="1.5" />
      <circle cx="5" cy="12.4" r="1.5" />
      <circle cx="11" cy="6" r="1.5" />
      <path d="M5 5.1v5.8M9.6 7.1c-2 .4-3.6 1.3-4.2 3" />
    </>,
  );

export const IconRefresh = (p: Props) => svg(p, <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.6V5h-2.4" />);

/** 撤销：箭头向左回头，尾巴向下兜住。重做是它的镜像。 */
export const IconUndo = (p: Props) =>
  svg(
    p,
    <>
      <path d="M6.2 3.4L3.2 6.5l3 3.1" />
      <path d="M3.2 6.5h6.4a3.4 3.4 0 0 1 0 6.8H6.4" />
    </>,
  );

export const IconRedo = (p: Props) =>
  svg(
    p,
    <>
      <path d="M9.8 3.4l3 3.1-3 3.1" />
      <path d="M12.8 6.5H6.4a3.4 3.4 0 0 0 0 6.8h3.2" />
    </>,
  );

export const IconChevron = (p: Props) => svg(p, <path d="M6 4l4 4-4 4" />);

export const IconChevronDown = (p: Props) => svg(p, <path d="M4 6l4 4 4-4" />);

export const IconSidebarToggle = (p: Props) => {
  const s = p.size ?? 16;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="1.6" y="2.6" width="12.8" height="10.8" rx="2.4" />
      <path d="M6.2 2.9v10.2" />
    </svg>
  );
};

export const IconX = (p: Props) => svg(p, <path d="M4 4l8 8M12 4l-8 8" />);

/** 分屏：一个方框被竖线一分为二，箭头指向新栏出现的一侧。 */
export const IconSplitRight = (p: Props) =>
  svg(
    p,
    <>
      <rect x="1.8" y="3" width="12.4" height="10" rx="1.6" />
      <path d="M8 3v10M10.6 6.4L12.2 8l-1.6 1.6" />
    </>,
  );

export const IconSplitDown = (p: Props) =>
  svg(
    p,
    <>
      <rect x="3" y="1.8" width="10" height="12.4" rx="1.6" />
      <path d="M3 8h10M6.4 10.6L8 12.2l1.6-1.6" />
    </>,
  );

export const IconMinus = (p: Props) => svg(p, <path d="M3.5 8h9" />);

export const IconSquare = (p: Props) => svg(p, <rect x="4" y="4" width="8" height="8" rx="1" />);

export const IconCommand = (p: Props) => svg(p, <path d="M3 6h10M3 10h6" />);

export const IconCheck = (p: Props) => svg(p, <path d="M3 8.4l3.2 3.2L13 5.2" />);

/** 检查清单：两行"勾 + 条目"。比单个对勾更像"逐条过一遍"。 */
export const IconChecklist = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.4 4.9l1.5 1.5 2.6-2.8M9.2 4.8h4.4" />
      <path d="M2.4 11.2l1.5 1.5 2.6-2.8M9.2 11.1h4.4" />
    </>,
  );

export const IconSidebar = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.5" y="3" width="11" height="10" rx="1.6" />
      <path d="M6.4 3v10" />
    </>,
  );

export const IconCalendar = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.5" y="3.6" width="11" height="9.9" rx="1.6" />
      <path d="M2.5 6.6h11M5.6 2.2v2.6M10.4 2.2v2.6" />
    </>,
  );

export const IconHome = (p: Props) =>
  svg(p, <path d="M2.6 7.4L8 2.8l5.4 4.6M4.2 6.6v6.6h7.6V6.6" />);

/** 引用：一对实心引号。实心比描边更像排版里的引号，也不容易和列表图标混淆。 */
export const IconQuote = (p: Props) =>
  svg(
    p,
    <path
      d="M3 10.6V8.6c0-2.2 1.2-3.8 3.4-4.6l.6 1.2c-1.1.5-1.8 1.3-1.9 2.4H6.8v3zM9.4 10.6V8.6c0-2.2 1.2-3.8 3.4-4.6l.6 1.2c-1.1.5-1.8 1.3-1.9 2.4h1.7v3z"
      fill="currentColor"
      stroke="none"
    />,
  );

export const IconListUl = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="3.6" cy="5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="3.6" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="3.6" cy="11" r="0.9" fill="currentColor" stroke="none" />
      <path d="M6.4 5h7M6.4 8h7M6.4 11h7" />
    </>,
  );

export const IconListOl = (p: Props) =>
  svg(
    p,
    <>
      <path d="M3.4 3.6h1.2v3M3.2 9.4c0-.6.5-1 1.1-1s1 .4 1 1c0 .8-2.1 1.4-2.1 2.8h2.2" />
      <path d="M7.4 5.2h6M7.4 8h6M7.4 10.8h6" />
    </>,
  );

export const IconTask = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.2" y="3.2" width="4.4" height="4.4" rx="1.3" />
      <path d="M3.4 5.4l1 1 1.7-1.9" />
      <rect x="2.2" y="8.6" width="4.4" height="4.4" rx="1.3" />
      <path d="M9.2 5.4h4.4M9.2 10.8h4.4" />
    </>,
  );

export const IconCode = (p: Props) =>
  svg(p, <path d="M5.6 4.4L2.4 8l3.2 3.6M10.4 4.4L13.6 8l-3.2 3.6" />);

/** 混合模式：方块一半填实——排版生效，但标记还留在正文里。 */
export const IconHalf = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2" />
      <path d="M2.6 13.4h10.8L2.6 2.6z" fill="currentColor" stroke="none" opacity="0.55" />
    </>,
  );

/** 直观模式：只看见排版结果，看不见标记。 */
export const IconEye = (p: Props) =>
  svg(
    p,
    <>
      <path d="M1.9 8s2.3-4.2 6.1-4.2S14.1 8 14.1 8s-2.3 4.2-6.1 4.2S1.9 8 1.9 8z" />
      <circle cx="8" cy="8" r="1.9" />
    </>,
  );

export const IconTable = (p: Props) =>
  svg(
    p,
    <>
      <rect x="2.4" y="3.2" width="11.2" height="9.6" rx="1.4" />
      <path d="M2.4 6.4h11.2M6.2 6.4v6.4" />
    </>,
  );

export const IconRule = (p: Props) => svg(p, <path d="M2.6 8h10.8" />);

export const IconFocus = (p: Props) =>
  svg(
    p,
    <>
      <path d="M2.6 6V3.4a.8.8 0 0 1 .8-.8H6M10 2.6h2.6a.8.8 0 0 1 .8.8V6M13.4 10v2.6a.8.8 0 0 1-.8.8H10M6 13.4H3.4a.8.8 0 0 1-.8-.8V10" />
      <circle cx="8" cy="8" r="1.2" />
    </>,
  );

export const IconGear = (p: Props) =>
  svg(
    p,
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8l.7 1.6 1.7-.5.5 1.7 1.6.7-.5 1.7 1.2 1.2-1.2 1.2.5 1.7-1.6.7-.5 1.7-1.7-.5L8 14.2l-.7-1.6-1.7.5-.5-1.7-1.6-.7.5-1.7L2.8 8l1.2-1.2-.5-1.7 1.6-.7.5-1.7 1.7.5z" />
    </>,
  );
