import { createSignal } from "solid-js";
import { isDesktop, probeObsidian } from "../../ipc";
import { t } from "../../i18n";
import { DEMO_ROOT } from "../demo";
import { chooseVault } from "../fs";
import { loadInto, openVault } from "../io";
import { updateNotesConfig, type NotesConfig } from "../store/config";
import { errorText } from "../errors";
import { markOnboardingDone } from "./store";
import type { ImportState } from "./OnboardingSteps";

/** Obsidian 导入：先读取配置给用户看，确认后才打开库。 */
export function useImportFlow(options: {
  setError: (message: string) => void;
  onReady: () => void;
}) {
  const [importing, setImporting] = createSignal<ImportState | null>(null);

  const startImport = async () => {
    const root = await chooseVault();
    if (!root) return;
    if (!isDesktop) {
      openVault(DEMO_ROOT);
      markOnboardingDone();
      await loadInto("开始这里.md");
      return;
    }
    try {
      const profile = await probeObsidian(root);
      setImporting({ root, profile });
      options.onReady();
    } catch (err) {
      options.setError(t("notes.onboarding.error", { reason: errorText(err) }));
    }
  };

  const openImported = () => {
    const item = importing();
    if (!item) return;
    openVault(item.root);
    markOnboardingDone();
    const profile = item.profile;
    const patch: Partial<NotesConfig> = {};
    if (profile.attachmentDir) patch.attachmentDir = profile.attachmentDir;
    // Rust 侧是自由字符串（Obsidian 的取值空间比我们的大），只认认识的三个
    const location = profile.newNoteLocation;
    if (location === "root" || location === "current" || location === "folder") {
      patch.newNoteLocation = location;
    }
    if (profile.newNoteDir) patch.newNoteDir = profile.newNoteDir;
    if (profile.dailyDir) patch.dailyDir = profile.dailyDir;
    if (profile.dailyFormat) patch.dailyFormat = profile.dailyFormat;
    if (profile.dailyTemplate) patch.dailyTemplate = profile.dailyTemplate;
    updateNotesConfig(patch);
  };

  return { importing, startImport, openImported };
}
