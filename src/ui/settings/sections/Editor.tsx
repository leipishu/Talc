import { settings, toggleImmersive, updateSettings, type DefaultView } from "../../../app/settings";
import { t } from "../../../i18n";
import { Row, Section, Segmented, Toggle } from "../controls";

export function EditorSettings() {
  return (
    <>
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
      <Section title={t("settings.writing")}>
        <Row label={t("settings.immersive")} hint={t("settings.immersiveHint")}>
          <button class="btn btn--tiny" onClick={toggleImmersive}>
            {t("settings.enter")}
          </button>
        </Row>
      </Section>
    </>
  );
}
