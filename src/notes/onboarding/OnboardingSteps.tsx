import { For, Show } from "solid-js";
import type { ObsidianProfile } from "../../ipc";
import type { DefaultView } from "../../app/settings";
import { t } from "../../i18n";
import { IconFolder, IconNote, IconPlus } from "../../ui/icons";
import { pickVault } from "../io";
import { NOTES_VIEWS } from "../store/tabs";
import { Button } from "../../ui/kit/core/Button";
import { Select } from "../../ui/Select";

/** 输入框撑满一行：与同一列里的下拉框对齐，不然四个控件三种宽度。 */
const FULL = { width: "100%" } as const;

/** 建库向导里可改的那几项。剩下的（自动保存间隔、状态栏……）建完再在设置里调。 */
export interface VaultConfig {
  dailyDir: string;
  templateDir: string;
  attachmentDir: string;
  notesView: DefaultView;
}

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
          <Button onClick={props.onChooseParent}>
            <IconFolder size={12} />
            <span>{t("notes.onboarding.chooseParent")}</span>
          </Button>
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
        <Button onClick={props.onBack}>{t("notes.onboarding.back")}</Button>
        <Button tone="accent" disabled={!props.parent || !props.name.trim()} onClick={props.onNext}>
          {t("notes.onboarding.next")}
        </Button>
      </div>
    </>
  );
}

export function PresetStep(props: {
  preset: "sample" | "blank";
  onPreset: (next: "sample" | "blank") => void;
  onBack: () => void;
  onNext: () => void;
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
      <div class="nonboard__actions">
        <Button onClick={props.onBack}>{t("notes.onboarding.back")}</Button>
        <Button tone="accent" onClick={props.onNext}>
          {t("notes.onboarding.next")}
        </Button>
      </div>
    </>
  );
}

/** 配置步骤的按钮排：取消只在"已经有一个库"时出现。 */
function ConfigActions(props: {
  busy: boolean;
  onBack: () => void;
  onCreate: (skip: boolean) => void;
  onCancel?: () => void;
}) {
  return (
    <div class="nonboard__actions">
      <Show when={props.onCancel}>
        <Button appearance="ghost" onClick={props.onCancel}>
          {t("notes.onboarding.cancel")}
        </Button>
      </Show>
      <Button onClick={props.onBack} disabled={props.busy}>
        {t("notes.onboarding.back")}
      </Button>
      <Button onClick={() => props.onCreate(true)} disabled={props.busy}>
        {t("notes.onboarding.skipConfig")}
      </Button>
      <Button tone="accent" onClick={() => props.onCreate(false)} disabled={props.busy}>
        {props.busy ? t("notes.onboarding.creating") : t("notes.onboarding.create")}
      </Button>
    </div>
  );
}

export function ConfigStep(props: {
  config: VaultConfig;
  onConfig: (next: Partial<VaultConfig>) => void;
  busy: boolean;
  error: string;
  onBack: () => void;
  onCreate: (skip: boolean) => void;
  /** 已经有一个库时才给：走到这一步也能直接退出去。 */
  onCancel?: () => void;
}) {
  const views = NOTES_VIEWS.map((view) => ({ id: view.id, label: t(view.label) }));
  return (
    <>
      <p class="nwelcome__body">{t("notes.onboarding.configBody")}</p>
      <div class="nonboard__form">
        <label class="nonboard__label">{t("notes.onboarding.dailyDir")}</label>
        <input
          class="ui-input"
          style={FULL}
          value={props.config.dailyDir}
          onInput={(event) => props.onConfig({ dailyDir: event.currentTarget.value })}
        />
        <label class="nonboard__label">{t("notes.onboarding.templateDir")}</label>
        <input
          class="ui-input"
          style={FULL}
          value={props.config.templateDir}
          onInput={(event) => props.onConfig({ templateDir: event.currentTarget.value })}
        />
        <label class="nonboard__label">{t("notes.onboarding.attachmentDir")}</label>
        <input
          class="ui-input"
          style={FULL}
          value={props.config.attachmentDir}
          onInput={(event) => props.onConfig({ attachmentDir: event.currentTarget.value })}
        />
        <label class="nonboard__label">{t("notes.onboarding.view")}</label>
        <Select
          label={t("notes.onboarding.view")}
          value={props.config.notesView}
          options={views}
          onChange={(id) => props.onConfig({ notesView: id as DefaultView })}
        />
      </div>
      <Show when={props.error}>
        <p class="nonboard__error">{props.error}</p>
      </Show>
      <ConfigActions
        busy={props.busy}
        onBack={props.onBack}
        onCreate={props.onCreate}
        onCancel={props.onCancel}
      />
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
        <Button onClick={props.onBack}>{t("notes.onboarding.back")}</Button>
        <Button tone="accent" onClick={props.onOpen}>
          {t("notes.onboarding.open")}
        </Button>
      </div>
    </>
  );
}
