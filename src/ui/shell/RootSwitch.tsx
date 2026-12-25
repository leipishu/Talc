import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { openFile } from "../../app/openFiles";
import { activeTab, currentMode, rootName, sessions, tabName } from "../../app/modes";
import type { ModeId } from "../../app/modes/types";
import { t } from "../../i18n";
import { RootMenu } from "./RootMenu";

/** 顶栏的"换文件夹"：与笔记顶栏的库切换同一个位置、同一个动作。
 *
 *  博客换的是仓库根，换根之后文章库、发布检查、Git 面板都跟着换，打开的标签
 *  一并清掉：标签属于旧根，留着就是一组指向上一棵树的死链接（见
 *  `document.switchRoot`）。
 *
 *  简单模式的单位是文件：这里显示当前文件名，最近列表也是文件——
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

  const current = () => {
    const mode = id();
    if (!mode) return null;
    return mode === "simple" ? (activeTab(mode)?.path ?? null) : sessions[mode].root;
  };

  const title = () => {
    const mode = id();
    if (!mode) return "";
    if (mode === "simple") return activeTab(mode)?.path ?? t("cmd.openFile");
    return sessions[mode].root ?? t("article.openFolder");
  };

  const openLabel = (mode: ModeId) => t(mode === "simple" ? "cmd.openFile" : "cmd.openFolder");
  const pick = (mode: ModeId) => void (mode === "simple" ? openFile() : openFolder());

  return (
    <Show when={id()}>
      <RootMenu
        mode={id}
        name={() => name() ?? t(simple() ? "cmd.openFile" : "article.openFolder")}
        title={title}
        current={current}
        triggerClass="tb-folder"
        nameClass="tb-folder__name"
        openLabel={openLabel}
        onOpen={pick}
      />
    </Show>
  );
}
