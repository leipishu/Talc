import { t } from "../../../i18n";
import { Section } from "../controls";

export function AboutSection() {
  return (
    <Section title={t("settings.aboutTitle")}>
      <div class="settings__about">
        <p>{t("settings.aboutBody")}</p>
        <dl>
          <dt>{t("settings.aboutVersion")}</dt>
          <dd>0.0.0</dd>
          <dt>{t("settings.aboutLicense")}</dt>
          <dd>MIT / Apache-2.0</dd>
          <dt>{t("settings.aboutRepo")}</dt>
          <dd>github.com/leipishu/Talc</dd>
        </dl>
      </div>
    </Section>
  );
}
