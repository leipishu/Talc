import { createMemo, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import { joinPath, parentOf } from "../fs";
import { createUntitled } from "../fileOps";
import { markChecklist } from "../onboarding/checklistStore";
import { renderTemplate } from "../daily/template";
import { notesConfig } from "../store/config";
import type { NewNoteLocation } from "../store/config";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";
import { PRESETS, listTemplates, presetBody, readTemplate } from "./templates";
import type { Selection } from "./TemplateList";

/** "选哪个模板"。预设与模板目录里的文件走同一条预览路径，
 *  创建时只认最终正文，不关心它从哪来。 */
export function useTemplateChoice() {
  const root = (): string => workspace.vault ?? "";
  const [selected, setSelected] = createSignal<Selection>({ kind: "preset", id: "blank" });
  const [files, { refetch }] = createResource(root, listTemplates);
  const [fileText] = createResource(
    () => (selected().kind === "file" ? selected().id : null),
    async (path) => (path ? readTemplate(root(), path) : ""),
  );

  const body = createMemo(() => {
    const current = selected();
    if (current.kind === "preset") {
      return presetBody(PRESETS.find((item) => item.id === current.id) ?? PRESETS[0]);
    }
    return fileText() ?? "";
  });

  return { selected, setSelected, files, refetch, body };
}

/** "建到哪、叫什么"。位置默认取配置，但弹窗里可以临时改——
 *  改的是这一次，不动库的长期设置。 */
export function useNewNoteTarget(dir: () => string | null) {
  const [name, setName] = createSignal(t("notes.tree.newNoteName"));
  const [location, setLocation] = createSignal<NewNoteLocation>(notesConfig().newNoteLocation);
  const [folder, setFolder] = createSignal(notesConfig().newNoteDir);

  const targetDir = (): string | undefined => {
    const vault = workspace.vault ?? "";
    if (dir()) return dir() ?? undefined;
    if (location() === "current") {
      const path = activeTab()?.path;
      return path ? parentOf(path) : vault;
    }
    if (location() === "folder" && folder().trim()) return joinPath(vault, folder().trim());
    return vault;
  };

  /** 建完返回 true，调用方据此关弹窗。正文里的 `{{title}}` 用最终文件名，
   *  所以内容必须等名字定下来再算——`createUntitled` 的回调就是为这个留的。 */
  const create = async (template: string): Promise<boolean> => {
    const now = new Date();
    const path = await createUntitled(
      targetDir(),
      async (stem) => renderTemplate(template, { title: stem, date: now }),
      name(),
    );
    if (path !== null) markChecklist("note");
    return path !== null;
  };

  return { name, setName, location, setLocation, folder, setFolder, create };
}
