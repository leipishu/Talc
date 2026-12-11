import { t } from "../../i18n";
import { IconPlus } from "../icons";
import { IconButton } from "../kit/core/IconButton";

/** 顶栏的「新建」，紧跟在仓库 / 库切换之后。
 *
 *  这里只画按钮：动作由调用方给。博客与简单模式走 `app/newMode` 的分派，
 *  笔记顶栏直接请笔记模式打开库向导——把分派写死在按钮里，笔记的首屏
 *  就会为了一个加号把博客的会话机一起背进闭包。 */
export function NewButton(props: { onClick: () => void }) {
  return (
    <IconButton label={t("create.new")} onClick={props.onClick}>
      <IconPlus size={14} />
    </IconButton>
  );
}
