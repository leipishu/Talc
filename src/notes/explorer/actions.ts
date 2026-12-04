import { baseName } from "../fs";
import { t } from "../../i18n";
import { createFolderIn, createUntitled, revealNoteFile, trashNoteFile } from "../io";
import type { MenuItem } from "./TreeMenu";

export interface Target {
  path: string;
  kind: "file" | "dir";
}

export interface MenuActions {
  startRename: (path: string) => void;
  /** 新建出来的条目要立刻进入重命名，所以把路径回传给调用方。 */
  afterCreate: (path: string | null) => void;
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
    { label: t("notes.tree.newNote"), run: () => void createUntitled(dir) },
    {
      label: t("notes.tree.newFolder"),
      run: () => void createFolderIn(dir).then(actions.afterCreate),
    },
  ];
}

function copyItems(target: Target): MenuItem[] {
  const name = baseName(target.path);
  const items: MenuItem[] = [];
  if (target.kind === "file") {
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

  const head = target.kind === "dir" ? createItems(target.path, actions) : [];
  return [
    ...head,
    ...copyItems(target),
    { label: t("notes.tree.rename"), run: () => actions.startRename(target.path) },
    { label: t("notes.tree.trash"), danger: true, run: () => void trashNoteFile(target.path) },
  ];
}
