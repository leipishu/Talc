import { For, Show } from "solid-js";
import {
  ACCENTS,
  setThemeMode,
  settings,
  updateSettings,
  type AccentMode,
  type AccentName,
  type ThemeMode,
} from "../../../../app/settings";
import { t, type MessageKey } from "../../../../i18n";
import { Button } from "../../../kit/core/Button";
import { Input } from "../../../kit/core/Input";
import { Segmented } from "../../../kit/core/Segmented";
import { Row, Section } from "../../controls";

const look = () => settings().appearance;

function ThemeRow() {
  return (
    <Row label={t("settings.theme")}>
      <Segmented
        value={look().theme}
        options={[
          { id: "dark" as const, label: t("theme.dark") },
          { id: "light" as const, label: t("theme.light") },
          { id: "sepia" as const, label: t("theme.sepia") },
          { id: "system" as const, label: t("theme.system") },
        ]}
        onPick={(id) => setThemeMode(id as ThemeMode)}
      />
    </Row>
  );
}

function AccentDots() {
  return (
    <Row label={t("settings.accent")} hint={t("settings.accentHint")}>
      <div class="accents">
        <For each={ACCENTS}>
          {(accent) => (
            <button
              class="accents__dot"
              classList={{
                "is-on": look().accent === accent.id && look().accentMode === "preset",
              }}
              style={{ "--dot": `var(--accent-${accent.id})` }}
              title={t(accent.label as MessageKey)}
              aria-label={t(accent.label as MessageKey)}
              onClick={() =>
                updateSettings({
                  appearance: { accent: accent.id as AccentName, accentMode: "preset" },
                })
              }
            />
          )}
        </For>
      </div>
    </Row>
  );
}

function AccentSourceRow() {
  return (
    <Row label={t("settings.accentMode")}>
      <Segmented
        value={look().accentMode}
        options={[
          { id: "preset" as const, label: t("settings.accentPreset") },
          { id: "custom" as const, label: t("settings.accentCustom") },
          { id: "system" as const, label: t("settings.accentSystem") },
        ]}
        onPick={(id) => updateSettings({ appearance: { accentMode: id as AccentMode } })}
      />
    </Row>
  );
}

function CustomColorRow() {
  const setColor = (value: string): void => updateSettings({ appearance: { accentCustom: value } });

  return (
    <Show when={look().accentMode === "custom"}>
      <Row label={t("settings.accentCustomColor")}>
        <div class="toolbar-size">
          <input
            type="color"
            class="ui-input sheet__input"
            aria-label={t("settings.accentCustomColor")}
            value={look().accentCustom}
            onChange={(event) => setColor(event.currentTarget.value)}
          />
          <Input class="sheet__input" value={look().accentCustom} onChange={setColor} />
        </div>
      </Row>
    </Show>
  );
}

/** 配色：主题、预设色板、自定义色与系统色。自定义色只改一个 CSS 变量。 */
export function ColorSection() {
  return (
    <Section title={t("settings.section.color")}>
      <ThemeRow />
      <AccentDots />
      <AccentSourceRow />
      <CustomColorRow />
      <Row label={t("settings.accentReset")}>
        <Button
          size="sm"
          onClick={() =>
            updateSettings({
              appearance: { accent: "sage", accentMode: "preset", accentCustom: "#5e7a66" },
            })
          }
        >
          {t("settings.resetAction")}
        </Button>
      </Row>
    </Section>
  );
}
