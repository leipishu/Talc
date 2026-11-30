import { useMode } from "../../app/modes/context";
import { countWords } from "../../app/text";
import { t } from "../../i18n";

export function SimpleStatus() {
  const ctx = useMode();
  return (
    <footer class="statusbar">
      <div class="sb-group">
        <span class="sb-item">{ctx.session.dirty ? "未保存" : "已保存"}</span>
      </div>
      <div class="sb-group">
        <span class="sb-item">{t("status.words", { count: countWords(ctx.text()) })}</span>
        <span class="sb-item">UTF-8</span>
        <span class="sb-item">LF</span>
      </div>
    </footer>
  );
}
