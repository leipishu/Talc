import { capabilities, setCapability, type Capabilities } from "../../../app/capabilities";
import type { MessageKey } from "../../../i18n";
import { closeGraph, graphOpen } from "../../../notes/graph/store";
import { setWorkspace, workspace } from "../../../notes/store/workspace";
import { t } from "../../../i18n";
import { Row, Section } from "../controls";
import { Toggle } from "../../kit/core/Toggle";

const ITEMS: { id: keyof Capabilities; label: MessageKey; hint: MessageKey }[] = [
  { id: "graph", label: "settings.cap.graph", hint: "settings.cap.graphHint" },
  { id: "templates", label: "settings.cap.templates", hint: "settings.cap.templatesHint" },
  { id: "bookmarks", label: "settings.cap.bookmarks", hint: "settings.cap.bookmarksHint" },
  { id: "daily", label: "settings.cap.daily", hint: "settings.cap.dailyHint" },
];

export function CapabilitiesSection() {
  return (
    <Section title={t("settings.nav.capabilities")}>
      {ITEMS.map((item) => (
        <Row label={t(item.label)} hint={t(item.hint)}>
          <Toggle
            on={capabilities()[item.id]}
            onChange={(next) => {
              setCapability(item.id, next);
              if (!next && item.id === "bookmarks" && workspace.left.view === "bookmarks") {
                setWorkspace("left", "view", "files");
              }
              if (!next && item.id === "graph" && graphOpen()) closeGraph();
            }}
          />
        </Row>
      ))}
    </Section>
  );
}
