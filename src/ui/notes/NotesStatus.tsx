import { useMode } from "../../app/modes/context";
import { countWords } from "../../app/text";
import { t } from "../../i18n";
import { vault } from "../../app/vault";

export function NotesStatus() {
  const ctx = useMode();
  const notes = () => (vault()?.nodes ?? []).filter((node) => node.kind === "file").length;
  const words = () => countWords(ctx.text());

  return (
    <footer class="statusbar">
      <div class="sb-group">
        <span class="sb-item">{t("status.files", { count: notes() })}</span>
        <span class="sb-item">{ctx.session.root ? t("status.vaultOn") : t("status.vaultOff")}</span>
      </div>
      <div class="sb-group">
        <span class="sb-item">{t("status.words", { count: words() })}</span>
      </div>
    </footer>
  );
}
