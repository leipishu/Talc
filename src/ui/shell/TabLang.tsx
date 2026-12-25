import { Show } from "solid-js";
import { localeLabel } from "../../app/locale";
import { currentMode, sessions } from "../../app/modes/store";
import { t } from "../../i18n";

/** 标签上的语言标记：同一篇开着中英文两个标签时，不点开也能分清哪篇是哪篇。
 *  博客标签传当前模式仓库根；笔记标签把库根显式传进来。 */
export function TabLang(props: { path: string | null | undefined; root?: string | null }) {
  const label = () => {
    let root = props.root;
    if (root === undefined) {
      const mode = currentMode();
      root = mode ? sessions[mode].root : null;
    }
    return localeLabel(props.path, root);
  };
  return (
    <Show when={label()}>
      {(text) => (
        <span class="bsearch__tag" title={t("article.locale", { lang: text() })}>
          {text()}
        </span>
      )}
    </Show>
  );
}
