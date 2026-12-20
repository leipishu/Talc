import { For, createMemo } from "solid-js";
import { wordStats } from "../../app/wordCount";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { Dialog } from "../kit/overlay/Dialog";

/** 字数详情弹窗。
 *
 *  样式走内联对象——项目的样式棘轮只允许 CSS 总行数下降，而这张表是
 *  一次性布局，没有复用价值。颜色与字号全部引用既有设计令牌。 */
const BODY = {
  padding: "14px 20px 6px",
  overflowY: "auto",
};
const ROW = {
  display: "flex",
  "justify-content": "space-between",
  "align-items": "baseline",
  gap: "24px",
  padding: "7px 0",
  "border-bottom": "1px solid var(--stroke)",
  "font-size": "var(--fs-meta)",
};
const LABEL = { color: "var(--text-2)" };
const LABEL_MAIN = { color: "var(--text-1)", "font-weight": "600" };
const VALUE = {
  color: "var(--text-1)",
  "font-variant-numeric": "tabular-nums",
};
const VALUE_MAIN = {
  color: "var(--text-1)",
  "font-variant-numeric": "tabular-nums",
  "font-weight": "600",
  "font-size": "var(--fs-ui-lg)",
};
const NOTE = {
  margin: "12px 0 4px",
  color: "var(--text-3)",
  "font-size": "var(--fs-meta)",
  "line-height": "1.6",
};

export default function WordCountDialog(props: { text: () => string; onClose: () => void }) {
  const stats = createMemo(() => wordStats(props.text()));
  const rows = createMemo(() => [
    { label: t("wordCount.words"), value: stats().words, main: true },
    {
      label: t("wordCount.charsIncludingPunctuation"),
      value: stats().charsIncludingPunctuation,
      main: false,
    },
    {
      label: t("wordCount.charsExcludingPunctuation"),
      value: stats().charsExcludingPunctuation,
      main: false,
    },
    { label: t("wordCount.chineseChars"), value: stats().chineseChars, main: false },
    { label: t("wordCount.englishChars"), value: stats().englishChars, main: false },
    {
      label: t("wordCount.numbersAndPunctuation"),
      value: stats().numbersAndPunctuation,
      main: false,
    },
    { label: t("wordCount.rawChars"), value: stats().rawChars, main: false },
  ]);

  return (
    <Dialog label={t("wordCount.title")} size="sm" onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("wordCount.title")}</h2>
      </header>
      <div style={BODY}>
        <For each={rows()}>
          {(row) => (
            <div style={ROW}>
              <span style={row.main ? LABEL_MAIN : LABEL}>{row.label}</span>
              <span style={row.main ? VALUE_MAIN : VALUE}>{row.value.toLocaleString()}</span>
            </div>
          )}
        </For>
        <p style={NOTE}>{t("wordCount.note")}</p>
      </div>
      <footer class="ui-dialog__foot">
        <Button onClick={props.onClose}>{t("settings.close")}</Button>
      </footer>
    </Dialog>
  );
}
