import { open, save } from "@tauri-apps/plugin-dialog";
import { touchLastmod } from "../doc/frontmatter";
import { t } from "../i18n";
import { isDesktop, readDocument, writeDocument } from "../ipc";
import { currentMode, openDoc, patch, replaceDoc, sessions } from "./modes/store";
import { remember } from "./recent";
import { showToast } from "./store";

const MARKDOWN = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** 磁盘上的最后一份内容，用来判断 lastmod 是否该动。 */
const snapshots = new Map<string, string>();

export async function openFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ multiple: false, directory: false, filters: [MARKDOWN] });
  if (typeof picked !== "string") return;

  try {
    const content = await readDocument(picked);
    snapshots.set(picked, content);
    openDoc(picked, content);
    remember(id, picked);
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function saveFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }

  let target = sessions[id].docPath;
  if (!target) {
    const picked = await save({ filters: [MARKDOWN], defaultPath: "未命名.md" });
    if (!picked) return;
    target = picked;
  }

  const current = sessions[id].text;
  const previous = snapshots.get(target) ?? current;
  const next = current === previous ? current : touchLastmod(current);

  try {
    await writeDocument(target, next);
    snapshots.set(target, next);
    if (next !== current) replaceDoc(next);
    patch(id, { docPath: target, saved: sessions[id].text, dirty: false });
    showToast(t("toast.saved"));
  } catch (error) {
    showToast(t("toast.saveFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function openFolder(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  remember(id, picked);
  patch(id, { root: picked });
}

/** 面板点开文件时统一走这里，避免每处各写一遍 try/catch。 */
export async function readInto(path: string): Promise<void> {
  try {
    const content = await readDocument(path);
    snapshots.set(path, content);
    openDoc(path, content);
  } catch (error) {
    showToast(t("toast.openFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}
