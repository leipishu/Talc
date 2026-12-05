import { Show } from "solid-js";
import { t } from "../../../i18n";
import { notesConfig, updateNotesConfig, type NewNoteLocation } from "../../../notes/store/config";
import { workspace } from "../../../notes/store/workspace";
import { pickVault } from "../../../notes/io";
import { Empty, Row, Section, Segmented, TextRow } from "../controls";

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

export function NotesSection() {
  return (
    <Show
      when={workspace.vault}
      fallback={
        <Empty
          title={t("settings.emptyNotes")}
          body={t("settings.emptyNotesHint")}
          action={{ label: t("settings.openVault"), run: () => void pickVault() }}
        />
      }
    >
      <NotesSettings />
    </Show>
  );
}
