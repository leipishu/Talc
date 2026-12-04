import { t } from "../../i18n";
import { IconFolder, IconNote } from "../../ui/icons";
import { pickVault } from "../io";

/** 未打开库时的第一屏。只给一件事：选文件夹。 */
export function Welcome() {
  return (
    <div class="nwelcome">
      <div class="nwelcome__card">
        <span class="nwelcome__icon">
          <IconNote size={22} />
        </span>
        <h1 class="nwelcome__title">{t("notes.welcome.title")}</h1>
        <p class="nwelcome__body">{t("notes.welcome.body")}</p>
        <button class="nbtn nbtn--primary" onClick={() => void pickVault()}>
          <IconFolder size={14} />
          <span>{t("notes.welcome.open")}</span>
        </button>
        <p class="nwelcome__hint">{t("notes.welcome.hint")}</p>
      </div>
    </div>
  );
}
