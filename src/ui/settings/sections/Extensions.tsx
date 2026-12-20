import { For } from "solid-js";
import { extensions, setFeature } from "../../../app/extensions";
import {
  EXT_FEATURES,
  FEATURE_MODES,
  type ExtFeature,
  type FeatureMode,
} from "../../../app/features";
import { t, type MessageKey } from "../../../i18n";
import { Row, Section } from "../controls";
import { Toggle } from "../../kit/core/Toggle";

const MODE_LABEL: Record<FeatureMode, MessageKey> = {
  blog: "mode.blog",
  notes: "mode.notes",
  simple: "mode.simple",
};

const FEATURE_LABEL: Record<ExtFeature, MessageKey> = {
  math: "ext.math",
  mermaid: "ext.mermaid",
  canvas: "ext.canvas",
  github: "ext.github",
  callout: "ext.callout",
  container: "ext.container",
};

const FEATURE_HINT: Record<ExtFeature, MessageKey> = {
  math: "ext.mathHint",
  mermaid: "ext.mermaidHint",
  canvas: "ext.canvasHint",
  github: "ext.githubHint",
  callout: "ext.calloutHint",
  container: "ext.containerHint",
};

/** 扩展能力按模式分别开关：同一个库在博客里发出去要克制，在笔记里可以全开。
 *  博客默认只开公式，图表与白板要自己打开。 */
export function ExtensionsSection() {
  return (
    <Section title={t("settings.extensions")}>
      <div class="ext-settings__note">{t("settings.extensionsHint")}</div>
      <For each={EXT_FEATURES}>
        {(feature) => (
          <Row label={t(FEATURE_LABEL[feature])} hint={t(FEATURE_HINT[feature])}>
            <div class="ext-modes">
              <For each={FEATURE_MODES}>
                {(mode) => (
                  <label class="ext-mode">
                    <span>{t(MODE_LABEL[mode])}</span>
                    <Toggle
                      on={extensions()[mode][feature]}
                      onChange={(next) => setFeature(mode, feature, next)}
                    />
                  </label>
                )}
              </For>
            </div>
          </Row>
        )}
      </For>
    </Section>
  );
}
