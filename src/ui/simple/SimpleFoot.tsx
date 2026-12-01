import { useMode } from "../../app/modes/context";
import { countWords } from "../../app/text";
import { t } from "../../i18n";

/** 简单模式没有侧栏，所以只在纸的右下角留一行：字数 · 存盘状态。
 *  很淡、不抢字，但一直在。 */
export function SimpleFoot() {
  const ctx = useMode();

  return (
    <div class="simple-foot" aria-hidden="true">
      <span>{t("status.words", { count: countWords(ctx.text()) })}</span>
      <span class="simple-foot__dot" />
      <span>{ctx.session.dirty ? t("status.dirty") : t("status.saved")}</span>
    </div>
  );
}
