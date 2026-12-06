import { open, save } from "@tauri-apps/plugin-dialog";
import { createDir, isDesktop } from "../../ipc";
import { t } from "../../i18n";
import { openWorkspaceAt } from "../../app/openWorkspace";
import { showToast } from "../../app/store";
import { setSingleRoot, singleRoot, type SingleKind } from "./single";

function modeOf(kind: SingleKind): "notes" | "blog" {
  return kind === "note" ? "notes" : "blog";
}

export function openSingle(kind: SingleKind): void {
  const root = singleRoot(kind);
  if (!root) return;
  void openWorkspaceAt(modeOf(kind), root).catch(() =>
    showToast(t("toast.openFailed", { code: "workspace" })),
  );
}

export async function pickSingle(kind: SingleKind): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  setSingleRoot(kind, picked);
  openSingle(kind);
}

export async function createSingle(kind: SingleKind): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await save({ defaultPath: kind === "note" ? "新的笔记库" : "新的博客" });
  if (!picked) return;
  try {
    await createDir(picked);
  } catch {
    showToast(t("toast.createFailed", { code: "folder" }));
    return;
  }
  setSingleRoot(kind, picked);
  openSingle(kind);
}
