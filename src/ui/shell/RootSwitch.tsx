import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { openFile } from "../../app/openFiles";
import { activeTab, currentMode, rootName, sessions, tabName } from "../../app/modes";
import { t } from "../../i18n";
import { IconChevronDown } from "../icons";

/** 顶栏的"换文件夹"：与笔记顶栏的库切换同一个位置、同一个动作。
 *
 *  博客换的是仓库根，换根之后文章库、发布检查、Git 面板都跟着换，打开的标签
 *  一并清掉：标签属于旧根，留着就是一组指向上一棵树的死链接（见
 *  `document.switchRoot`）。
 *
 *  简单模式的单位是文件：这里显示当前文件名，点开的是文件选择器——
 *  它没有"换文件夹"这个动作。 */
export function RootSwitch() {
  const id = () => currentMode();
  const simple = () => id() === "simple";

  const name = () => {
    const mode = id();
    if (!mode) return null;
    if (mode === "simple") {
      const tab = activeTab(mode);
      return tab ? tabName(tab) : null;
    }
    return rootName(mode);
  };

  const title = () => {
    const mode = id();
    if (!mode) return "";
    if (mode === "simple") return activeTab(mode)?.path ?? t("cmd.openFile");
    return sessions[mode].root ?? t("article.openFolder");
  };

  return (
    <Show when={id()}>
      <button
        class="tb-folder"
        title={title()}
        onClick={() => void (simple() ? openFile() : openFolder())}
      >
        <span class="tb-folder__name">
          {name() ?? t(simple() ? "cmd.openFile" : "article.openFolder")}
        </span>
        <IconChevronDown size={10} />
      </button>
    </Show>
  );
}
