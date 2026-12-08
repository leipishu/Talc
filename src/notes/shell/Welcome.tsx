import { Show } from "solid-js";
import { t } from "../../i18n";
import { IconFolder, IconNote } from "../../ui/icons";
import { pickVault } from "../io";
import { Onboarding } from "../onboarding/Onboarding";
import { onboardingDone } from "../onboarding/store";
import { Button } from "../../ui/kit/core/Button";

/** 未打开库时的第一屏。首次进入走三步向导，之后只留一个打开入口。 */
export function Welcome() {
  return (
    <Show when={!onboardingDone()} fallback={<SimpleWelcome />}>
      <Onboarding />
    </Show>
  );
}

function SimpleWelcome() {
  return (
    <div class="nwelcome">
      <div class="nwelcome__card">
        <span class="nwelcome__icon">
          <IconNote size={22} />
        </span>
        <h1 class="nwelcome__title">{t("notes.welcome.title")}</h1>
        <p class="nwelcome__body">{t("notes.welcome.body")}</p>
        <Button tone="accent" onClick={() => void pickVault()}>
          <IconFolder size={14} />
          <span>{t("notes.welcome.open")}</span>
        </Button>
        <p class="nwelcome__hint">{t("notes.welcome.hint")}</p>
      </div>
    </div>
  );
}
