import { isImagePath } from "../../editor/assets";
import { baseName, relativeOf } from "../fs";
import { insertImageAtCursor, insertNoteEmbedAtCursor } from "../imageInsert";
import { t } from "../../i18n";
import { openNotesExportForPath } from "../export";
import { openDaily } from "../daily/daily";
import { createFolderIn, revealNoteFile, trashNoteFile } from "../fileOps";
import { openGraph } from "../graph/store";
import { openSnapshots } from "../snapshots/store";
import { openNewNote } from "../templates/store";
import { workspace } from "../store/workspace";
import type { MenuItem } from "./TreeMenu";

export interface Target {
  path: string;
  kind: "file" | "dir";
}

export interface MenuActions {
  startRename: (path: string) => void;
  /** 新建出来的条目要立刻进入重命名，所以把路径回传给调用方。 */
  afterCreate: (path: string | null) => void;
  /** 当前多选中的路径。用函数而不是快照——菜单是在点击那一刻才读的。 */
  selection: () => string[];
  trashMany: (paths: string[]) => void;
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败，不打断操作
  }
}

function createItems(dir: string | undefined, actions: MenuActions): MenuItem[] {
  return [
    { label: t("notes.tree.newNote"), run: () => openNewNote(dir ?? null) },
    // 日记与模板都按"库配置"落盘，忽略右键所在的目录：在 `项目/` 上右键
    // 想要的是"今天的日记"，不是"在项目里建一篇日记"
    { label: t("notes.daily.today"), run: () => void openDaily(0) },
    { label: t("notes.daily.template"), run: () => openNewNote(dir ?? null) },
    {
      label: t("notes.tree.newFolder"),
      run: () => void createFolderIn(dir).then(actions.afterCreate),
    },
  ];
}

function copyItems(target: Target, image: boolean): MenuItem[] {
  const name = baseName(target.path);
  const items: MenuItem[] = [];
  // 图片的"链接"是嵌入，不是 `[文字](路径)`；那一项只给正文文件
  if (target.kind === "file" && !image) {
    items.push({
      label: t("ctx.copyLink"),
      run: () => void copy(`[${name.replace(/\.mdx?$/, "")}](${target.path})`),
    });
  }
  items.push(
    { label: t("ctx.copyPath"), run: () => void copy(target.path) },
    { label: t("ctx.copyName"), run: () => void copy(name) },
    { label: t("notes.tree.reveal"), run: () => void revealNoteFile(target.path) },
  );
  return items;
}

/** 右键菜单的内容。空白处只有"新建"，条目上才有改名/删除/复制/定位。 */
export function menuItems(target: Target | null, actions: MenuActions): MenuItem[] {
  if (!target) return createItems(undefined, actions);

  // 右键点的是多选里的一员：菜单只留整组操作，避免"删了一个还剩一堆"的困惑
  const picked = actions.selection();
  if (picked.length > 1 && picked.includes(target.path)) {
    return [
      {
        label: t("notes.tree.trashMany", { count: picked.length }),
        danger: true,
        run: () => actions.trashMany(picked),
      },
    ];
  }

  const head = target.kind === "dir" ? createItems(target.path, actions) : [];
  const image = target.kind === "file" && isImagePath(target.path);
  return [
    ...head,
    // 图片：直接插到当前光标处，比"复制路径再自己拼语法"少两步
    ...(image
      ? [{ label: t("notes.tree.insertImage"), run: () => insertImageAtCursor(target.path) }]
      : []),
    // 笔记：同一种写法（`![[路径]]`），渲染成正文而不是一张图
    ...(target.kind === "file" && !image
      ? [{ label: t("notes.tree.insertEmbed"), run: () => insertNoteEmbedAtCursor(target.path) }]
      : []),
    // 导出只对 Markdown 正文有意义：图片、目录没有可导出的文档
    ...(target.kind === "file" && !image
      ? [{ label: t("export.action"), run: () => void openNotesExportForPath(target.path) }]
      : []),
    ...copyItems(target, image),
    // 图谱与历史版本只对正文有意义
    ...(image ? [] : [...graphItems(target), ...historyItems(target)]),
    { label: t("notes.tree.rename"), run: () => actions.startRename(target.path) },
    { label: t("notes.tree.trash"), danger: true, run: () => void trashNoteFile(target.path) },
  ];
}

/** 历史版本：每次保存都留了一份，改坏了从这里退回去。 */
function historyItems(target: Target): MenuItem[] {
  if (target.kind !== "file") return [];
  return [{ label: t("notes.tree.snapshots"), run: () => openSnapshots(target.path) }];
}

/** 局部图谱：从这一篇出发看 1–3 跳的邻居。目录没有"邻居"的概念，只在文件上给。 */
function graphItems(target: Target): MenuItem[] {
  if (target.kind !== "file") return [];
  return [
    {
      label: t("notes.tree.graph"),
      run: () => {
        const root = workspace.vault;
        if (root) openGraph(relativeOf(root, target.path));
      },
    },
  ];
}
