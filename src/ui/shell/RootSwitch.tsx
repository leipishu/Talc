import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { currentMode, rootName, sessions } from "../../app/modes";
import { t } from "../../i18n";
import { IconChevronDown } from "../icons";

/** 顶栏的"换文件夹"：与笔记顶栏的库切换同一个位置、同一个动作。
 *
 *  博客的根是一个仓库：换根之后文章库、发布检查、Git 面板都跟着换，
 *  打开着的标签保持原样——博客允许同时编辑根目录以外的文件，换根不该把它们关掉。 */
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
