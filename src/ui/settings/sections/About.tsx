import { t } from "../../../i18n";
import { openExternal } from "../../../ipc";
import { TalcMark, TalcWordmark } from "../../brand";

/** 版本与仓库各写一处：版本号目前与 package.json / tauri.conf.json 同步手改。 */
const VERSION = "0.0.0";
const AUTHOR = "leipishu";
const REPO = "https://github.com/leipishu/Talc";

/** 关于：应用图标、字标、版本、一句说明，再下面是三行元信息。整列居中。 */
export function AboutSection() {
  const openRepo = (): void => {
    void openExternal(REPO).catch(() => {
      // 浏览器预览里没有后端，链接只作展示
    });
  };

  return (
    <div class="about">
      <div class="about__icon" aria-hidden="true">
        <TalcMark size={58} />
      </div>
      <div class="about__word">
        <TalcWordmark height={52} />
      </div>
      <p class="about__version">
        <span>{t("settings.aboutVersion")}</span>
        {VERSION}
      </p>
      <p class="about__desc">{t("settings.aboutBody")}</p>
      <dl class="about__meta">
        <div>
          <dt>{t("settings.aboutAuthor")}</dt>
          <dd>{AUTHOR}</dd>
        </div>
        <div>
          <dt>{t("settings.aboutProject")}</dt>
          <dd>
            <button class="about__link" onClick={openRepo}>
              {REPO.replace("https://", "")}
            </button>
          </dd>
        </div>
        <div>
          <dt>{t("settings.aboutLicense")}</dt>
          <dd>MIT OR Apache-2.0</dd>
        </div>
      </dl>
    </div>
  );
}
