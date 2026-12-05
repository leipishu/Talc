import { resetSettings, setSettingsOpen } from "../../../app/settings";
import { t } from "../../../i18n";
import { replayOnboarding } from "../../../notes/onboarding/store";
import { Row, Section } from "../controls";

export function AdvancedSection() {
  const reset = () => {
    if (!window.confirm(t("settings.resetConfirm"))) return;
    resetSettings();
  };

  return (
    <Section title={t("settings.nav.advanced")}>
      <Row label={t("settings.reset")} hint={t("settings.resetHint")}>
        <button class="btn btn--tiny" onClick={reset}>
          {t("settings.resetAction")}
        </button>
      </Row>
      <Row label={t("settings.replay")} hint={t("settings.replayHint")}>
        <button
          class="btn btn--tiny"
          onClick={() => {
            setSettingsOpen(false);
            replayOnboarding();
          }}
        >
          {t("settings.replayAction")}
        </button>
      </Row>
    </Section>
  );
}
