import { createSignal, lazy, Show, Suspense } from "solid-js";
import { countWords } from "../../app/text";
import { t } from "../../i18n";

/** 弹窗按需加载：状态栏是笔记首屏的静态依赖，Dialog / Button 不进首屏闭包。 */
const WordCountDialog = lazy(() => import("./WordCountDialog"));

/** 状态栏上的字数：点开是一张类似 Word「字数统计」的明细。 */
export function WordCountButton(props: { text: () => string; class?: string }) {
  const [open, setOpen] = createSignal(false);

  return (
    <>
      <button
        type="button"
        class={props.class ?? "nstatus__item nstatus__btn"}
        style={{
          cursor: "pointer",
          "pointer-events": "auto",
          padding: 0,
          border: 0,
          background: "transparent",
          color: "inherit",
          font: "inherit",
        }}
        title={t("wordCount.hint")}
        onClick={() => setOpen(true)}
      >
        {t("status.words", { count: countWords(props.text()) })}
      </button>
      <Show when={open()}>
        <Suspense>
          <WordCountDialog text={props.text} onClose={() => setOpen(false)} />
        </Suspense>
      </Show>
    </>
  );
}
