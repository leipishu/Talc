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
        <span class="sb-item">{notes()} 个文件</span>
        <span class="sb-item">{ctx.session.root ? "vault 已挂载" : "未打开 vault"}</span>
      </div>
      <div class="sb-group">
        <span class="sb-item">{t("status.words", { count: words() })}</span>
      </div>
    </footer>
  );
}
