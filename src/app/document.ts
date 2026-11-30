import { open, save } from "@tauri-apps/plugin-dialog";
import { touchLastmod } from "../doc/frontmatter";
import { remember } from "./recent";
import { t } from "../i18n";
import { isDesktop, readDocument, writeDocument } from "../ipc";
import {
  docPath,
  loadDocument,
  replaceDoc,
  route,
  setDirty,
  setVaultRoot,
  showToast,
  text,
} from "./store";

const MARKDOWN = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** Last content written to disk, used to decide whether `lastmod` should move. */
let snapshot = "";

export async function openFile(): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ multiple: false, directory: false, filters: [MARKDOWN] });
  if (typeof picked !== "string") return;

  try {
    const content = await readDocument(picked);
    snapshot = content;
    loadDocument(picked, content);
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function saveFile(): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }

  let target = docPath();
  if (!target) {
    const picked = await save({ filters: [MARKDOWN], defaultPath: "未命名.md" });
    if (!picked) return;
    target = picked;
  }

  const current = text();
  const next = current === snapshot ? current : touchLastmod(current);

  try {
    await writeDocument(target, next);
    snapshot = next;
    if (next !== current) replaceDoc(next);
    setDirty(false);
    showToast(t("toast.saved"));
  } catch (error) {
    showToast(t("toast.saveFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function openFolder(): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked === "string") {
    remember(route(), picked);
    setVaultRoot(picked);
  }
}
