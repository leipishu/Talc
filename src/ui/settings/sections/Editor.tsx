import {
  settings,
  toggleImmersive,
  updateSettings,
  type MenuItemId,
  type DefaultView,
} from "../../../app/settings";
import { For } from "solid-js";
import { t, type MessageKey } from "../../../i18n";
import { BLOCK_ENTRIES, EDIT_ENTRIES, INLINE_ENTRIES } from "../../shell/menuCatalog";
import { Row, Section } from "../controls";
import { Segmented } from "../../kit/core/Segmented";
import { Toggle } from "../../kit/core/Toggle";
import { Button } from "../../kit/core/Button";

function EditorBasics() {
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
      <Row label={t("settings.autosaveDelay")}>
        <Segmented
          value={String(settings().editor.autosaveDelayMs)}
          options={[
            { id: "1000", label: "1s" },
            { id: "2000", label: "2s" },
            { id: "5000", label: "5s" },
          ]}
          onPick={(id) =>
            updateSettings({ editor: { autosaveDelayMs: Number(id) as 1000 | 2000 | 5000 } })
          }
        />
      </Row>
    </Section>
  );
}

function EditorBehavior() {
  return (
    <Section title={t("settings.behavior")}>
      <Row label={t("settings.spellcheck")}>
        <Toggle
          on={settings().editor.spellcheck}
          onChange={(next) => updateSettings({ editor: { spellcheck: next } })}
        />
      </Row>
      <Row label={t("settings.tabSize")} hint={t("settings.reopenHint")}>
        <Segmented
          value={String(settings().editor.tabSize)}
          options={[
            { id: "2", label: "2" },
            { id: "4", label: "4" },
          ]}
          onPick={(id) => updateSettings({ editor: { tabSize: Number(id) as 2 | 4 } })}
        />
      </Row>
      <Row label={t("settings.closeBrackets")} hint={t("settings.reopenHint")}>
        <Toggle
          on={settings().editor.closeBrackets}
          onChange={(next) => updateSettings({ editor: { closeBrackets: next } })}
        />
      </Row>
      <Row label={t("settings.previewOpen")}>
        <Toggle
          on={settings().editor.previewOpen}
          onChange={(next) => updateSettings({ editor: { previewOpen: next } })}
        />
      </Row>
    </Section>
  );
}

function FormatRow(props: { id: MenuItemId; label: MessageKey }) {
  return (
    <Row label={t(props.label)}>
      <Toggle
        on={settings().editor.formatItems[props.id]}
        onChange={(next) =>
          updateSettings({
            editor: { formatItems: { ...settings().editor.formatItems, [props.id]: next } },
          })
        }
      />
    </Row>
  );
}

/** 工具栏与右键菜单显示哪些语法：逐项开关，按小标题分三组平铺。 */
function FormatMenuSection() {
  return (
    <Section title={t("settings.formatMenu")}>
      <Section title={t("ctx.section.edit")}>
        <For each={EDIT_ENTRIES}>{(entry) => <FormatRow id={entry.id} label={entry.label} />}</For>
      </Section>
      <Section title={t("ctx.section.format")}>
        <For each={INLINE_ENTRIES}>
          {(entry) => <FormatRow id={entry.id} label={entry.label} />}
        </For>
      </Section>
      <Section title={t("ctx.section.block")}>
        <For each={BLOCK_ENTRIES}>{(entry) => <FormatRow id={entry.id} label={entry.label} />}</For>
      </Section>
    </Section>
  );
}

function Writing() {
  return (
    <Section title={t("settings.writing")}>
      <Row label={t("settings.immersive")} hint={t("settings.immersiveHint")}>
        <Button size="sm" onClick={toggleImmersive}>
          {t("settings.enter")}
        </Button>
      </Row>
    </Section>
  );
}

export function EditorSettings() {
  return (
    <>
      <EditorBasics />
      <EditorBehavior />
      <FormatMenuSection />
      <Writing />
    </>
  );
}
