import { For, Show } from "solid-js";
import type { ObsidianProfile } from "../../ipc";
import { t } from "../../i18n";
import { IconFolder, IconNote, IconPlus } from "../../ui/icons";
import { pickVault } from "../io";

export type ImportState = { root: string; profile: ObsidianProfile };

export function StartStep(props: { onNew: () => void; onImport: () => void }) {
  return (
    <div class="nonboard__choices">
      <button class="nonboard__choice nonboard__choice--primary" onClick={props.onNew}>
        <IconPlus size={14} />
        <span>
          <strong>{t("notes.onboarding.new")}</strong>
          <em>{t("notes.onboarding.newHint")}</em>
        </span>
      </button>
      <button class="nonboard__choice" onClick={() => void pickVault()}>
        <IconFolder size={14} />
        <span>
          <strong>{t("notes.onboarding.open")}</strong>
          <em>{t("notes.onboarding.openHint")}</em>
        </span>
      </button>
      <button class="nonboard__choice" onClick={props.onImport}>
        <IconFolder size={14} />
        <span>
          <strong>{t("notes.onboarding.import")}</strong>
          <em>{t("notes.onboarding.importHint")}</em>
        </span>
      </button>
    </div>
  );
}

export function NewStep(props: {
  parent: string;
  name: string;
  onChooseParent: () => void;
  onName: (value: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <div class="nonboard__form">
        <label class="nonboard__label">{t("notes.onboarding.location")}</label>
        <div class="nonboard__row">
          <button class="nbtn" onClick={props.onChooseParent}>
            <IconFolder size={12} />
            <span>{t("notes.onboarding.chooseParent")}</span>
          </button>
          <span class="nonboard__path">{props.parent || t("notes.onboarding.noParent")}</span>
        </div>
        <label class="nonboard__label" for="onboarding-name">
          {t("notes.onboarding.name")}
        </label>
        <input
          id="onboarding-name"
          class="sheet__input"
          value={props.name}
          placeholder={t("notes.onboarding.namePlaceholder")}
          onInput={(event) => props.onName(event.currentTarget.value)}
        />
      </div>
      <div class="nonboard__actions">
        <button class="nbtn" onClick={props.onBack}>
          {t("notes.onboarding.back")}
        </button>
        <button
          class="nbtn nbtn--primary"
          disabled={!props.parent || !props.name.trim()}
          onClick={props.onNext}
        >
          {t("notes.onboarding.next")}
        </button>
      </div>
    </>
  );
}

export function PresetStep(props: {
  preset: "sample" | "blank";
  error: string;
  busy: boolean;
  onPreset: (next: "sample" | "blank") => void;
  onBack: () => void;
  onCreate: () => void;
}) {
  return (
    <>
      <div class="nonboard__choices">
        <button
          class="nonboard__choice"
          classList={{ "is-on": props.preset === "sample" }}
          onClick={() => props.onPreset("sample")}
        >
          <IconNote size={14} />
          <span>
            <strong>{t("notes.onboarding.sample")}</strong>
            <em>{t("notes.onboarding.sampleHint")}</em>
          </span>
        </button>
        <button
          class="nonboard__choice"
          classList={{ "is-on": props.preset === "blank" }}
          onClick={() => props.onPreset("blank")}
        >
          <IconFolder size={14} />
          <span>
            <strong>{t("notes.onboarding.blank")}</strong>
            <em>{t("notes.onboarding.blankHint")}</em>
          </span>
        </button>
      </div>
      <Show when={props.error}>
        <p class="nonboard__error">{props.error}</p>
      </Show>
      <div class="nonboard__actions">
        <button class="nbtn" onClick={props.onBack} disabled={props.busy}>
          {t("notes.onboarding.back")}
        </button>
        <button class="nbtn nbtn--primary" onClick={props.onCreate} disabled={props.busy}>
          {props.busy ? t("notes.onboarding.creating") : t("notes.onboarding.create")}
        </button>
      </div>
    </>
  );
}

export function ImportStep(props: { item: ImportState; onBack: () => void; onOpen: () => void }) {
  const rows = () => {
    const profile = props.item.profile;
    return [
      { label: t("notes.onboarding.importAttachment"), value: profile.attachmentDir },
      { label: t("notes.onboarding.importNewNote"), value: profile.newNoteDir },
      { label: t("notes.onboarding.importDaily"), value: profile.dailyDir },
      { label: t("notes.onboarding.importTemplate"), value: profile.dailyTemplate },
    ].filter((row) => row.value);
  };
  return (
    <>
      <p class="nonboard__path">{props.item.root}</p>
      <Show
        when={props.item.profile.found}
        fallback={<p class="nwelcome__body">{t("notes.onboarding.importNone")}</p>}
      >
        <div class="nonboard__import">
          <strong>{t("notes.onboarding.importMapped")}</strong>
          <For each={rows()}>
            {(row) => (
              <div class="nonboard__importRow">
                <span>{row.label}</span>
                <em>{row.value}</em>
              </div>
            )}
          </For>
          <p class="nwelcome__hint">{t("notes.onboarding.importReadonly")}</p>
        </div>
      </Show>
      <div class="nonboard__actions">
        <button class="nbtn" onClick={props.onBack}>
          {t("notes.onboarding.back")}
        </button>
        <button class="nbtn nbtn--primary" onClick={props.onOpen}>
          {t("notes.onboarding.open")}
        </button>
      </div>
    </>
  );
}
