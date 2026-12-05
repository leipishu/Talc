import { t } from "../../../i18n";
import { Empty } from "../controls";

export function AboutSection() {
  return <Empty title={t("settings.aboutTitle")} body={t("settings.aboutBody")} />;
}
