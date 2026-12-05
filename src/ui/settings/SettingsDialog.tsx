import { For, Show, type JSX } from "solid-js";
import {
  ACCENTS,
  setSettingsOpen,
  setThemeMode,
  settings,
  toggleImmersive,
  updateSettings,
  type AccentName,
  type DefaultView,
  type SizeName,
  type ThemeMode,
  type WidthName,
} from "../../app/settings";
import { route } from "../../app/modes";
import { locale, setLocale, t, type Locale, type MessageKey } from "../../i18n";
import { notesConfig, updateNotesConfig, type NewNoteLocation } from "../../notes/store/config";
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

function Appearance() {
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
    </Section>
  );
}

function EditorSettings() {
  return (
    <Section title={t("settings.editor")}>
      <Row label={t("settings.defaultView")} hint={t("settings.defaultViewHint")}>
        <Segmented
          value={settings().editor.defaultView}
          options={[
            { id: "wysiwyg" as const, label: t("mode.wysiwyg") },
            { id: "hybrid" as const, label: t("mode.hybrid") },
            { id: "source" as const, label: t("mode.source") },
          ]}
          onPick={(id) => updateSettings({ editor: { defaultView: id as DefaultView } })}
        />
      </Row>
      <Row label={t("settings.lineNumbers")}>
        <Toggle
          on={settings().editor.lineNumbers}
          onChange={(next) => updateSettings({ editor: { lineNumbers: next } })}
        />
      </Row>
      <Row label={t("settings.autosave")} hint={t("settings.autosaveHint")}>
        <Toggle
          on={settings().editor.blogAutosave}
          onChange={(next) => updateSettings({ editor: { blogAutosave: next } })}
        />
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

function TextRow(props: {
  label: string;
  hint?: string;
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  return (
    <Row label={props.label} hint={props.hint}>
      <input
        class="sheet__input"
        value={props.value}
        placeholder={props.placeholder ?? ""}
        spellcheck={false}
        // 失焦/回车才写回：每敲一个字都落一次 localStorage 没有意义
        onChange={(event) => props.onCommit(event.currentTarget.value)}
      />
    </Row>
  );
}

/** 笔记组只在笔记模式下出现：博客与简单模式没有日记、模板这些概念，
 *  摆在这里只会让人问"这个日记是给谁的"。 */
function NotesSettings() {
  const config = () => notesConfig();

  return (
    <Section title={t("notes.settings.title")}>
      <TextRow
        label={t("notes.settings.dailyDir")}
        hint={t("notes.settings.dailyDirHint")}
        value={config().dailyDir}
        onCommit={(dailyDir) => updateNotesConfig({ dailyDir })}
      />
      <TextRow
        label={t("notes.settings.dailyFormat")}
        hint={t("notes.settings.dailyFormatHint")}
        value={config().dailyFormat}
        onCommit={(dailyFormat) => updateNotesConfig({ dailyFormat })}
      />
      <TextRow
        label={t("notes.settings.dailyTemplate")}
        hint={t("notes.settings.dailyTemplateHint")}
        value={config().dailyTemplate}
        placeholder="模板/日记模板.md"
        onCommit={(dailyTemplate) => updateNotesConfig({ dailyTemplate })}
      />
      <TextRow
        label={t("notes.settings.templateDir")}
        hint={t("notes.settings.templateDirHint")}
        value={config().templateDir}
        onCommit={(templateDir) => updateNotesConfig({ templateDir })}
      />
      <Row label={t("notes.settings.newNote")}>
        <Segmented
          value={config().newNoteLocation}
          options={[
            { id: "root" as const, label: t("notes.settings.newNoteRoot") },
            { id: "current" as const, label: t("notes.settings.newNoteCurrent") },
            { id: "folder" as const, label: t("notes.settings.newNoteFolder") },
          ]}
          onPick={(id) => updateNotesConfig({ newNoteLocation: id as NewNoteLocation })}
        />
      </Row>
      <Show when={config().newNoteLocation === "folder"}>
        <TextRow
          label={t("notes.settings.newNoteDir")}
          hint={t("notes.settings.newNoteDirHint")}
          value={config().newNoteDir}
          onCommit={(newNoteDir) => updateNotesConfig({ newNoteDir })}
        />
      </Show>
    </Section>
  );
}

/** 设置页：外观、编辑器、写作三组，改动立即生效；笔记模式下多一组笔记配置。 */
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
          <Show when={route() === "notes"}>
            <NotesSettings />
          </Show>
        </div>
      </div>
    </div>
  );
}
