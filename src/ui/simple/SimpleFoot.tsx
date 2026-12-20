import { useMode } from "../../app/modes/context";
import { t } from "../../i18n";
import { WordCountButton } from "../wordCount/WordCountButton";

/** 简单模式没有侧栏，所以只在纸的右下角留一行：字数 · 存盘状态。
 *  很淡、不抢字，但一直在——"未保存"要能一眼看出来，否则它只是一行装饰。 */
export function SimpleFoot() {
  const ctx = useMode();

  return (
    <div class="simple-foot">
      <WordCountButton text={ctx.text} />
      <span class="simple-foot__dot" />
      <span classList={{ "is-dirty": ctx.session.dirty }}>
        {ctx.session.dirty ? t("status.dirty") : t("status.saved")}
      </span>
    </div>
  );
}
