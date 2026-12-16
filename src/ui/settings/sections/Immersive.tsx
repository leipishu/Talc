import { For } from "solid-js";
import { toggleImmersive } from "../../../app/immersive";
import { settings, updateSettings, type ImmersiveSettings } from "../../../app/settings";
import { t, type MessageKey } from "../../../i18n";
import { Row, Section } from "../controls";
import { Button } from "../../kit/core/Button";
import { Toggle } from "../../kit/core/Toggle";

type BoolKey = keyof ImmersiveSettings;

interface ToggleSpec {
  key: BoolKey;
  label: MessageKey;
  hint?: MessageKey;
}

const BEHAVIOR: ToggleSpec[] = [
  { key: "fullscreen", label: "immersive.fullscreen", hint: "immersive.fullscreenHint" },
  { key: "showExitHint", label: "immersive.showExit" },
];

const KEEP: ToggleSpec[] = [
  { key: "keepTopBar", label: "immersive.keepTopBar" },
  { key: "keepModeSwitch", label: "immersive.keepModeSwitch" },
  { key: "keepSidebar", label: "immersive.keepSidebar" },
  { key: "keepStatusBar", label: "immersive.keepStatusBar" },
  { key: "keepFormatBar", label: "immersive.keepFormatBar" },
];

function ToggleRow(props: { spec: ToggleSpec }) {
  const value = () => settings().immersive[props.spec.key];
  return (
    <Row label={t(props.spec.label)} hint={props.spec.hint ? t(props.spec.hint) : undefined}>
      <Toggle
        on={value()}
        onChange={(next) => updateSettings({ immersive: { [props.spec.key]: next } })}
      />
    </Row>
  );
}

/** 沉浸写作：入口、全屏行为，以及进入后保留哪些界面。
 *  默认保留图标条（面板收起可展开）、格式栏与悬浮退出按钮；顶栏、状态栏可在下面打开。 */
export function ImmersiveSection() {
  return (
    <>
      <Section title={t("settings.nav.immersive")}>
        <Row label={t("immersive.enter")} hint={t("immersive.enterHint")}>
          <Button size="sm" onClick={toggleImmersive}>
            {t("settings.enter")}
          </Button>
        </Row>
        <For each={BEHAVIOR}>{(spec) => <ToggleRow spec={spec} />}</For>
      </Section>

      <Section title={t("immersive.keepSection")}>
        <For each={KEEP}>{(spec) => <ToggleRow spec={spec} />}</For>
      </Section>
    </>
  );
}
