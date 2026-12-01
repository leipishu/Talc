import { For, type JSX } from "solid-js";
import {
  ACCENTS,
  setSettingsOpen,
  settings,
  toggleImmersive,
  updateSettings,
  type AccentName,
  type DefaultView,
  type SizeName,
  type WidthName,
} from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { t } from "../../i18n";
import { IconX } from "../icons";

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="sheet__section">
      <h3>{props.title}</h3>
      <div class="sheet__rows">{props.children}</div>
    </section>
  );
}

function Row(props: { label: string; hint?: string; children: JSX.Element }) {
  return (
    <div class="sheet__row">
      <div class="sheet__label">
        <span>{props.label}</span>
        {props.hint ? <em>{props.hint}</em> : null}
      </div>
      <div class="sheet__control">{props.children}</div>
    </div>
  );
}

function Segmented<T extends string>(props: {
  value: T;
  options: { id: T; label: string }[];
  onPick: (id: T) => void;
}) {
  return (
    <div class="seg">
      <For each={props.options}>
        {(option) => (
          <button
            class="seg__item"
            classList={{ "is-on": props.value === option.id }}
            onClick={() => props.onPick(option.id)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  );
}

function Toggle(props: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      class="switch"
      classList={{ "is-on": props.on }}
      role="switch"
      aria-checked={props.on}
      onClick={() => props.onChange(!props.on)}
    />
  );
}

function Appearance() {
  return (
    <Section title={t("settings.appearance")}>
      <Row label={t("settings.theme")}>
        <Segmented
          value={theme()}
          options={[
            { id: "dark" as const, label: t("theme.dark") },
            { id: "light" as const, label: t("theme.light") },
            { id: "sepia" as const, label: t("theme.sepia") },
          ]}
          onPick={() => cycleTheme()}
        />
      </Row>
      <Row label={t("settings.accent")}>
        <div class="accents">
          <For each={ACCENTS}>
            {(accent) => (
              <button
                class="accents__dot"
                classList={{ "is-on": settings().accent === accent.id }}
                style={{ "--dot": `var(--accent-${accent.id})` }}
                title={accent.label}
                aria-label={accent.label}
                onClick={() => updateSettings({ accent: accent.id as AccentName })}
              />
            )}
          </For>
        </div>
      </Row>
      <Row label={t("settings.size")}>
        <Segmented
          value={settings().size}
          options={[
            { id: "s" as const, label: t("settings.sizeS") },
            { id: "m" as const, label: t("settings.sizeM") },
            { id: "l" as const, label: t("settings.sizeL") },
          ]}
          onPick={(id) => updateSettings({ size: id as SizeName })}
        />
      </Row>
      <Row label={t("settings.width")}>
        <Segmented
          value={settings().width}
          options={[
            { id: "narrow" as const, label: t("settings.widthNarrow") },
            { id: "normal" as const, label: t("settings.widthNormal") },
            { id: "wide" as const, label: t("settings.widthWide") },
          ]}
          onPick={(id) => updateSettings({ width: id as WidthName })}
        />
      </Row>
      <Row label={t("settings.paper")} hint={t("settings.paperHint")}>
        <Toggle on={settings().paper} onChange={(next) => updateSettings({ paper: next })} />
      </Row>
    </Section>
  );
}

function EditorSettings() {
  return (
    <Section title={t("settings.editor")}>
      <Row label={t("settings.defaultView")} hint={t("settings.defaultViewHint")}>
        <Segmented
          value={settings().defaultView}
          options={[
            { id: "wysiwyg" as const, label: t("mode.wysiwyg") },
            { id: "hybrid" as const, label: t("mode.hybrid") },
            { id: "source" as const, label: t("mode.source") },
          ]}
          onPick={(id) => updateSettings({ defaultView: id as DefaultView })}
        />
      </Row>
      <Row label={t("settings.lineNumbers")}>
        <Toggle
          on={settings().lineNumbers}
          onChange={(next) => updateSettings({ lineNumbers: next })}
        />
      </Row>
      <Row label={t("settings.autosave")} hint={t("settings.autosaveHint")}>
        <Toggle on={settings().autosave} onChange={(next) => updateSettings({ autosave: next })} />
      </Row>
    </Section>
  );
}

function Writing() {
  return (
    <Section title={t("settings.writing")}>
      <Row label={t("settings.immersive")} hint={t("settings.immersiveHint")}>
        <button class="btn btn--tiny" onClick={toggleImmersive}>
          {t("settings.enter")}
        </button>
      </Row>
    </Section>
  );
}

/** 设置页：外观、编辑器、写作三组，改动立即生效。 */
export function SettingsDialog() {
  const close = () => setSettingsOpen(false);

  return (
    <div class="sheet" onClick={close}>
      <div class="sheet__panel" onClick={(event) => event.stopPropagation()}>
        <header class="sheet__head">
          <h2>{t("settings.title")}</h2>
          <button class="icon-btn" title={t("settings.close")} onClick={close}>
            <IconX size={12} />
          </button>
        </header>
        <div class="sheet__body">
          <Appearance />
          <EditorSettings />
          <Writing />
        </div>
      </div>
    </div>
  );
}
