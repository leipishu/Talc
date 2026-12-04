import { baseName } from "../fs";
import { t } from "../../i18n";
import { createUntitled, trashNoteFile } from "../io";
import type { MenuItem } from "./TreeMenu";

export interface Target {
  path: string;
  kind: "file" | "dir";
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败，不打断操作
  }
}

/** 右键菜单的内容。空白处只有"新建"，条目上才有改名/删除/复制。 */
export function menuItems(target: Target | null, startRename: (path: string) => void): MenuItem[] {
  if (!target) {
    return [{ label: t("notes.tree.newNote"), run: () => void createUntitled() }];
  }

  const name = baseName(target.path);
  const items: MenuItem[] = [];

  if (target.kind === "file") {
    items.push({
      label: t("ctx.copyLink"),
      run: () => void copy(`[${name.replace(/\.mdx?$/, "")}](${target.path})`),
    });
  } else {
    items.push({ label: t("notes.tree.newIn"), run: () => void createUntitled(target.path) });
  }

  items.push(
    { label: t("ctx.copyPath"), run: () => void copy(target.path) },
    { label: t("ctx.copyName"), run: () => void copy(name) },
    { label: t("notes.tree.rename"), run: () => startRename(target.path) },
    { label: t("notes.tree.trash"), danger: true, run: () => void trashNoteFile(target.path) },
  );
  return items;
}
