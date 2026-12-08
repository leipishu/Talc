import { For } from "solid-js";
import {
  ACCENTS,
  setThemeMode,
  settings,
  updateSettings,
  type AccentName,
  type Density,
  type Motion,
  type SizeName,
  type ThemeMode,
  type WidthName,
} from "../../../app/settings";
import { locale, setLocale, t, type Locale, type MessageKey } from "../../../i18n";
import { Row, Section } from "../controls";
import { Segmented } from "../../kit/core/Segmented";
import { Toggle } from "../../kit/core/Toggle";

function LanguageRow() {
  return (
    <Row label={t("settings.language")}>
      <Segmented
        value={locale()}
        options={[
          { id: "zh-CN" as const, label: t("settings.languageZh") },
          { id: "en-US" as const, label: t("settings.languageEn") },
        ]}
        onPick={(id) => setLocale(id as Locale)}
      />
    </Row>
  );
}

function ThemeRow() {
  return (
    <Row label={t("settings.theme")}>
      <Segmented
        value={settings().appearance.theme}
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

function AccentRow() {
  return (
    <Row label={t("settings.accent")}>
      <div class="accents">
        <For each={ACCENTS}>
          {(accent) => (
            <button
              class="accents__dot"
              classList={{ "is-on": settings().appearance.accent === accent.id }}
              style={{ "--dot": `var(--accent-${accent.id})` }}
              title={t(accent.label as MessageKey)}
              aria-label={t(accent.label as MessageKey)}
              onClick={() => updateSettings({ appearance: { accent: accent.id as AccentName } })}
            />
          )}
        </For>
      </div>
    </Row>
  );
}

export function Appearance() {
  return (
    <Section title={t("settings.appearance")}>
      <LanguageRow />
      <ThemeRow />
      <AccentRow />
      <Row label={t("settings.size")}>
        <Segmented
          value={settings().appearance.size}
          options={[
            { id: "s" as const, label: t("settings.sizeS") },
            { id: "m" as const, label: t("settings.sizeM") },
            { id: "l" as const, label: t("settings.sizeL") },
          ]}
          onPick={(id) => updateSettings({ appearance: { size: id as SizeName } })}
        />
      </Row>
      <Row label={t("settings.width")}>
        <Segmented
          value={settings().appearance.width}
          options={[
            { id: "narrow" as const, label: t("settings.widthNarrow") },
            { id: "normal" as const, label: t("settings.widthNormal") },
            { id: "wide" as const, label: t("settings.widthWide") },
          ]}
          onPick={(id) => updateSettings({ appearance: { width: id as WidthName } })}
        />
      </Row>
      <Row label={t("settings.paper")} hint={t("settings.paperHint")}>
        <Toggle
          on={settings().appearance.paper}
          onChange={(next) => updateSettings({ appearance: { paper: next } })}
        />
      </Row>
      <Row label={t("settings.density")}>
        <Segmented
          value={settings().appearance.density}
          options={[
            { id: "compact" as const, label: t("settings.densityCompact") },
            { id: "standard" as const, label: t("settings.densityStandard") },
          ]}
          onPick={(id) => updateSettings({ appearance: { density: id as Density } })}
        />
      </Row>
      <Row label={t("settings.motion")}>
        <Segmented
          value={settings().appearance.motion}
          options={[
            { id: "system" as const, label: t("settings.motionSystem") },
            { id: "full" as const, label: t("settings.motionFull") },
            { id: "reduced" as const, label: t("settings.motionReduced") },
          ]}
          onPick={(id) => updateSettings({ appearance: { motion: id as Motion } })}
        />
      </Row>
    </Section>
  );
}
