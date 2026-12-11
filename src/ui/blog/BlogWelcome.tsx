import { openBlogCreate } from "../../app/create";
import { pickWorkspace } from "../../app/openWorkspace";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconFolder, IconGlobe, IconPlus } from "../icons";
import { Button } from "../kit/core/Button";

/** 进了博客模式却还没有仓库时的第一屏。
 *
 *  以前这里是一张空白纸 + 侧栏的空态，用户得先知道"打开文件夹"在哪。
 *  现在把两条路摆在面前：从框架建一个，或者打开已有的站点目录。 */
export function BlogWelcome() {
  const open = (): void => {
    void pickWorkspace("blog").catch(() => showToast(t("launcher.dialogFailed")));
  };

  return (
    <div class="nwelcome">
      <div class="nwelcome__card">
        <span class="nwelcome__icon">
          <IconGlobe size={22} />
        </span>
        <h1 class="nwelcome__title">{t("blog.welcome.title")}</h1>
        <p class="nwelcome__body">{t("blog.welcome.body")}</p>
        <div class="single__actions">
          <Button tone="accent" onClick={openBlogCreate}>
            <IconPlus size={13} />
            <span>{t("blog.welcome.create")}</span>
          </Button>
          <Button onClick={open}>
            <IconFolder size={13} />
            <span>{t("blog.welcome.open")}</span>
          </Button>
        </div>
        <p class="nwelcome__hint">{t("blog.welcome.createHint")}</p>
      </div>
    </div>
  );
}
