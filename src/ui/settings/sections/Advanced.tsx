import { resetSettings, setSettingsOpen } from "../../../app/settings";
import { t } from "../../../i18n";
import { replayOnboarding } from "../../../notes/onboarding/store";
import { Row, Section } from "../controls";
import { Button } from "../../kit/core/Button";

export function AdvancedSection() {
  const reset = () => {
    if (!window.confirm(t("settings.resetConfirm"))) return;
    resetSettings();
  };

  return (
    <Section title={t("settings.nav.advanced")}>
      <Row label={t("settings.reset")} hint={t("settings.resetHint")}>
        <Button size="sm" onClick={reset}>
          {t("settings.resetAction")}
        </Button>
      </Row>
      <Row label={t("settings.replay")} hint={t("settings.replayHint")}>
        <Button
          size="sm"
          onClick={() => {
            setSettingsOpen(false);
            replayOnboarding();
          }}
        >
          {t("settings.replayAction")}
        </Button>
      </Row>
    </Section>
  );
}
