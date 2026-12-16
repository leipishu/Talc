import { For, Show, createSignal } from "solid-js";
import { setSettingsOpen } from "../../app/settings";
import { route } from "../../app/modes";
import { t, type MessageKey } from "../../i18n";
import { IconX } from "../icons";
import { AboutSection } from "./sections/About";
import { AdvancedSection } from "./sections/Advanced";
import { Appearance } from "./sections/Appearance";
import { BlogSection } from "./sections/Blog";
import { CapabilitiesSection } from "./sections/Capabilities";
import { EditorSettings } from "./sections/Editor";
import { ExtensionsSection } from "./sections/Extensions";
import { ImmersiveSection } from "./sections/Immersive";
import { IntegrationSection } from "./sections/Integration";
import { NotesSection } from "./sections/Notes";
import { ShortcutsSection } from "./sections/Shortcuts";
import { IconButton } from "../kit/core/IconButton";
import { Dialog } from "../kit/overlay/Dialog";
import "./settings.css";

type SectionId =
  | "appearance"
  | "editor"
  | "shortcuts"
  | "immersive"
  | "extensions"
  | "blog"
  | "notes"
  | "capabilities"
  | "integration"
  | "advanced"
  | "about";

const SECTIONS: { id: SectionId; label: MessageKey }[] = [
  { id: "appearance", label: "settings.nav.appearance" },
  { id: "editor", label: "settings.nav.editor" },
  { id: "shortcuts", label: "settings.nav.shortcuts" },
  { id: "immersive", label: "settings.nav.immersive" },
  { id: "extensions", label: "settings.nav.extensions" },
  { id: "blog", label: "settings.nav.blog" },
  { id: "notes", label: "settings.nav.notes" },
  { id: "capabilities", label: "settings.nav.capabilities" },
  { id: "integration", label: "settings.nav.integration" },
  { id: "advanced", label: "settings.nav.advanced" },
  { id: "about", label: "settings.nav.about" },
];

function initialSection(): SectionId {
  if (route() === "notes") return "notes";
  if (route() === "blog") return "blog";
  return "appearance";
}

function SettingsNav(props: { active: SectionId; onPick: (id: SectionId) => void }) {
  return (
    <nav class="settings__nav" aria-label={t("settings.title")}>
      <For each={SECTIONS}>
        {(item) => (
          <button
            class="settings__navItem"
            classList={{ "is-on": props.active === item.id }}
            aria-current={props.active === item.id ? "page" : undefined}
            onClick={() => props.onPick(item.id)}
          >
            {t(item.label)}
          </button>
        )}
      </For>
    </nav>
  );
}

function SettingsPane(props: { active: SectionId }) {
  return (
    <div class="settings__pane">
      <Show when={props.active === "appearance"}>
        <Appearance />
      </Show>
      <Show when={props.active === "editor"}>
        <EditorSettings />
      </Show>
      <Show when={props.active === "shortcuts"}>
        <ShortcutsSection />
      </Show>
      <Show when={props.active === "immersive"}>
        <ImmersiveSection />
      </Show>
      <Show when={props.active === "extensions"}>
        <ExtensionsSection />
      </Show>
      <Show when={props.active === "blog"}>
        <BlogSection />
      </Show>
      <Show when={props.active === "notes"}>
        <NotesSection />
      </Show>
      <Show when={props.active === "capabilities"}>
        <CapabilitiesSection />
      </Show>
      <Show when={props.active === "integration"}>
        <IntegrationSection />
      </Show>
      <Show when={props.active === "advanced"}>
        <AdvancedSection />
      </Show>
      <Show when={props.active === "about"}>
        <AboutSection />
      </Show>
    </div>
  );
}

/** 设置中心：左侧分类 + 右侧修改区。设置块按需加载，不占启动包。 */
export function SettingsDialog() {
  const close = () => setSettingsOpen(false);
  const [active, setActive] = createSignal<SectionId>(initialSection());

  return (
    <Dialog label={t("settings.title")} class="settings" onClose={close}>
      <header class="settings__head">
        <h2>{t("settings.title")}</h2>
        <IconButton label={t("settings.close")} onClick={close}>
          <IconX size={12} />
        </IconButton>
      </header>
      <div class="settings__body">
        <SettingsNav active={active()} onPick={setActive} />
        <SettingsPane active={active()} />
      </div>
    </Dialog>
  );
}
