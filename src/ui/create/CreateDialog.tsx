import { Show } from "solid-js";
import { blogOpen, closeBlogCreate } from "../../app/create";
import { t } from "../../i18n";
import { IconX } from "../icons";
import { IconButton } from "../kit/core/IconButton";
import { Dialog } from "../kit/overlay/Dialog";
import { BlogCreate } from "./BlogCreate";

/** 「新建」弹窗。现在只有博客这一条走弹窗：笔记的向导住在笔记模式里
 *  （它要用笔记的库与文案），简单模式直接开一张空白纸。
 *
 *  整块按需加载（`chunks.create`）：没点过新建的会话不会下载它。 */
export function CreateDialog() {
  return (
    <Show when={blogOpen()}>
      <Dialog size="md" label={t("create.title")} onClose={closeBlogCreate}>
        <header class="sheet__head">
          <h2>{t("create.blog")}</h2>
          <IconButton label={t("create.close")} onClick={closeBlogCreate}>
            <IconX size={12} />
          </IconButton>
        </header>
        <div class="sheet__body">
          <BlogCreate />
        </div>
      </Dialog>
    </Show>
  );
}
