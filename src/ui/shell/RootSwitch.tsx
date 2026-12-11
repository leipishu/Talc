import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { currentMode, rootName, sessions } from "../../app/modes";
import { t } from "../../i18n";
import { IconChevronDown } from "../icons";

/** 顶栏的"换文件夹"：与笔记顶栏的库切换同一个位置、同一个动作。
 *
 *  换根之后文章库、发布检查、Git 面板都跟着换，打开的标签一并清掉：
 *  标签属于旧根，留着就是一组指向上一棵树的死链接（见 `document.switchRoot`）。 */
export function RootSwitch() {
  const id = () => currentMode();
  const root = () => {
    const mode = id();
    return mode ? sessions[mode].root : null;
  };
  const name = () => {
    const mode = id();
    return mode ? rootName(mode) : null;
  };

  return (
    <Show when={id()}>
      <button
        class="tb-folder"
        title={root() ?? t("article.openFolder")}
        onClick={() => void openFolder()}
      >
        <span class="tb-folder__name">{name() ?? t("article.openFolder")}</span>
        <IconChevronDown size={10} />
      </button>
    </Show>
  );
}
