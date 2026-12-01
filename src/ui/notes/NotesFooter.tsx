import { useMode } from "../../app/modes/context";
import { countWords } from "../../app/text";
import { vault } from "../../app/vault";
import { t } from "../../i18n";

/** 侧栏脚：笔记数 · 当前字数。 */
export function NotesFooter() {
  const ctx = useMode();
  const notes = () => (vault()?.nodes ?? []).filter((node) => node.kind === "file").length;
  const words = () => countWords(ctx.text());

  return (
    <>
      <span class="sb-item" title={ctx.session.root ?? t("status.vaultOff")}>
        {t("status.files", { count: notes() })}
      </span>
      <span class="sb-item sb-count">{words()}</span>
    </>
  );
}
