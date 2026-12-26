import {
  settings,
  updateSettings,
  TOOLBAR_SCALE_MAX,
  TOOLBAR_SCALE_MIN,
  type CopyFormat,
  type DefaultView,
  type MenuItemId,
  type ToolbarDock,
} from "../../../app/settings";
import { SCALE_STEP } from "../../../editor/kit/toolbarDock";
import { For } from "solid-js";
import { t, type MessageKey } from "../../../i18n";
import { BLOCK_ENTRIES, EDIT_ENTRIES, INLINE_ENTRIES } from "../../shell/menuCatalog";
import { Row, Section } from "../controls";
import { Segmented } from "../../kit/core/Segmented";
import { Toggle } from "../../kit/core/Toggle";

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
      <Row label={t("settings.copyFormat")} hint={t("settings.copyFormatHint")}>
        <Segmented
          value={settings().editor.copyFormat}
          options={[
            { id: "markdown" as const, label: t("settings.copyFormatMarkdown") },
            { id: "plain" as const, label: t("settings.copyFormatPlain") },
            { id: "rich" as const, label: t("settings.copyFormatRich") },
          ]}
          onPick={(id) => updateSettings({ editor: { copyFormat: id as CopyFormat } })}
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
      <Row label={t("settings.typewriter")} hint={t("settings.typewriterHint")}>
        <Toggle
          on={settings().editor.typewriter}
          onChange={(next) => updateSettings({ editor: { typewriter: next } })}
        />
      </Row>
      <Row label={t("settings.snippets")} hint={t("settings.snippetsHint")}>
        <textarea
          class="ui-input"
          rows={4}
          spellcheck={false}
          style={{
            width: "100%",
            "min-height": "72px",
            padding: "6px 8px",
            "font-family": "var(--font-mono, monospace)",
            "font-size": "var(--fs-meta)",
            "line-height": "1.5",
            resize: "vertical",
          }}
          value={settings().editor.snippets}
          placeholder={'{\n  "post": "---\\ntitle: ${title}\\n---\\n$0"\n}'}
          onInput={(event) => updateSettings({ editor: { snippets: event.currentTarget.value } })}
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

/** 格式栏的停靠位置与大小：与拖动 / 滚轮改的是同一份设置。 */
function ToolbarSection() {
  const scale = () => settings().editor.toolbarScale;
  return (
    <Section title={t("settings.toolbar")}>
      <Row label={t("settings.toolbarDock")} hint={t("settings.toolbarDockHint")}>
        <Segmented
          value={settings().editor.toolbarDock}
          options={[
            { id: "top" as const, label: t("settings.toolbarDockTop") },
            { id: "left" as const, label: t("settings.toolbarDockLeft") },
            { id: "right" as const, label: t("settings.toolbarDockRight") },
            { id: "bottom" as const, label: t("settings.toolbarDockBottom") },
          ]}
          onPick={(id) => updateSettings({ editor: { toolbarDock: id as ToolbarDock } })}
        />
      </Row>
      <Row label={t("settings.toolbarScale")} hint={t("settings.toolbarScaleHint")}>
        <div class="toolbar-size">
          <input
            class="toolbar-size__range"
            type="range"
            min={TOOLBAR_SCALE_MIN}
            max={TOOLBAR_SCALE_MAX}
            step={SCALE_STEP}
            value={scale()}
            aria-label={t("settings.toolbarScale")}
            onInput={(event) =>
              updateSettings({ editor: { toolbarScale: Number(event.currentTarget.value) } })
            }
          />
          <span class="toolbar-size__value">{Math.round(scale() * 100)}%</span>
        </div>
      </Row>
    </Section>
  );
}

export function EditorSettings() {
  return (
    <>
      <EditorBasics />
      <ToolbarSection />
      <EditorBehavior />
      <FormatMenuSection />
    </>
  );
}
