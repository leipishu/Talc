import { createResource } from "solid-js";
import { useMode } from "../../app/modes/context";
import { countWords, readingMinutes } from "../../app/text";
import { gitRev } from "../../app/store";
import { t } from "../../i18n";
import { gitStatus, isDesktop } from "../../ipc";
import { IconBranch } from "../icons";

export function BlogStatus() {
  const ctx = useMode();
  const [status] = createResource(
    () => [ctx.session.root, gitRev()] as const,
    async ([root]) => {
      if (!isDesktop || !root) return null;
      try {
        return await gitStatus(root);
      } catch {
        return null;
      }
    },
  );

  const words = () => countWords(ctx.text());
  const changed = () => status()?.changes.length ?? 0;
  const toChanges = () => ctx.patch({ tool: "changes", panelOpen: true });

  return (
    <footer class="statusbar">
      <div class="sb-group">
        <span class="sb-item sb-item--branch">
          <IconBranch size={11} />
          {status()?.branch ?? "—"}
        </span>
        <button class="sb-item sb-item--link" onClick={toChanges}>
          {t("status.changed", { count: changed() })}
        </button>
        <button class="btn btn--tiny" disabled={changed() === 0} onClick={toChanges}>
          {t("status.commit")}
        </button>
      </div>
      <div class="sb-group">
        <span class="sb-item">{t("status.words", { count: words() })}</span>
        <span class="sb-item">{t("status.minutes", { count: readingMinutes(words()) })}</span>
      </div>
    </footer>
  );
}
