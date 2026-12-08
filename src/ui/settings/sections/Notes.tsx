import { Show } from "solid-js";
import { setSettingsOpen, type DefaultView } from "../../../app/settings";
import { t } from "../../../i18n";
import { replayTour } from "../../../notes/onboarding/tourStore";
import { notesConfig, updateNotesConfig, type NewNoteLocation } from "../../../notes/store/config";
import { setWorkspace, workspace } from "../../../notes/store/workspace";
import { pickVault } from "../../../notes/io";
import { ChipInput } from "../../ChipInput";
import { Empty, Row, Section, TextRow } from "../controls";
import { Segmented } from "../../kit/core/Segmented";
import { Toggle } from "../../kit/core/Toggle";
import { Button } from "../../kit/core/Button";

function NotesPaths() {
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
    </Section>
  );
}

function NotesNewNote() {
  const config = () => notesConfig();

  return (
    <Section title={t("settings.notesCreate")}>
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
      <TextRow
        label={t("settings.attachmentDir")}
        hint={t("settings.attachmentDirHint")}
        value={config().attachmentDir}
        placeholder="assets"
        onCommit={(attachmentDir) => updateNotesConfig({ attachmentDir })}
      />
      <Row label={t("settings.archiveDirs")} hint={t("settings.archiveDirsHint")}>
        <ChipInput
          values={config().archiveDirs}
          placeholder={t("settings.archiveDirsPlaceholder")}
          onChange={(archiveDirs) => updateNotesConfig({ archiveDirs })}
        />
      </Row>
    </Section>
  );
}

function NotesBehavior() {
  const config = () => notesConfig();

  return (
    <Section title={t("settings.behavior")}>
      <Row label={t("settings.notesView")}>
        <Segmented
          value={config().notesView}
          options={[
            { id: "wysiwyg" as const, label: t("mode.wysiwyg") },
            { id: "hybrid" as const, label: t("mode.hybrid") },
            { id: "source" as const, label: t("mode.source") },
          ]}
          onPick={(id) => updateNotesConfig({ notesView: id as DefaultView })}
        />
      </Row>
      <Row label={t("settings.statusBar")}>
        <Toggle
          on={config().statusBar}
          onChange={(statusBar) => {
            updateNotesConfig({ statusBar });
            setWorkspace("statusBar", statusBar);
          }}
        />
      </Row>
      <Row label={t("settings.graphOrphans")}>
        <Toggle
          on={config().graphOrphans}
          onChange={(graphOrphans) => updateNotesConfig({ graphOrphans })}
        />
      </Row>
      <Row label={t("settings.graphUnresolved")}>
        <Toggle
          on={config().graphUnresolved}
          onChange={(graphUnresolved) => updateNotesConfig({ graphUnresolved })}
        />
      </Row>
      <Row label={t("settings.notesAutosave")}>
        <Segmented
          value={String(config().autosaveDelayMs)}
          options={[
            { id: "500", label: "0.5s" },
            { id: "1200", label: "1.2s" },
            { id: "2000", label: "2s" },
          ]}
          onPick={(id) => updateNotesConfig({ autosaveDelayMs: Number(id) as 500 | 1200 | 2000 })}
        />
      </Row>
    </Section>
  );
}

/** 导览重放：与“重放引导”分开。那个会把库关掉重来，这个只重讲界面。 */
function NotesTour() {
  return (
    <Section title={t("settings.tourTitle")}>
      <Row label={t("settings.tour")} hint={t("settings.tourHint")}>
        <Button
          size="sm"
          onClick={() => {
            setSettingsOpen(false);
            replayTour();
          }}
        >
          {t("settings.tourAction")}
        </Button>
      </Row>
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
      <NotesPaths />
      <NotesNewNote />
      <NotesBehavior />
      <NotesTour />
    </Show>
  );
}
