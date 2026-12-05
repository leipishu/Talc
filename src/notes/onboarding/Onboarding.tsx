import { Show, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import { loadInto, openVault, pickVault } from "../io";
import { chooseVault, createFolder, createNoteFile } from "../fs";
import { updateNotesConfig } from "../store/config";
import { markOnboardingDone } from "./store";
import { sampleVault } from "./sample";
import { isDesktop } from "../../ipc";
import { DEMO_ROOT } from "../demo";
import { IconFolder, IconNote, IconPlus } from "../../ui/icons";

type Step = "start" | "new" | "preset";

function join(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${separator}${name}`;
}

function codeOf(error: unknown): string {
  return (error as { code?: string }).code ?? "unknown";
}

async function scaffold(root: string, preset: "sample" | "blank"): Promise<void> {
  if (preset === "blank") {
    updateNotesConfig({ dailyDir: "日记", templateDir: "模板", attachmentDir: "assets" });
    return;
  }
  const sample = sampleVault(locale());
  for (const dir of sample.dirs) await createFolder(root, dir);
  for (const file of sample.files) {
    try {
      await createNoteFile(root, file.path, file.text);
    } catch (error) {
      // 只跳过已存在的文件，别把真正的写入错误吞掉
      if (codeOf(error) !== "file.exists") throw error;
    }
  }
  updateNotesConfig(sample.config);
  await loadInto(sample.start);
}

function StartStep(props: { onNew: () => void }) {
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
      <button class="nonboard__choice" onClick={() => void pickVault()}>
        <IconFolder size={14} />
        <span>
          <strong>{t("notes.onboarding.import")}</strong>
          <em>{t("notes.onboarding.importHint")}</em>
        </span>
      </button>
    </div>
  );
}

function NewStep(props: {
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

function PresetStep(props: {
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

async function createVault(options: {
  parent: string;
  name: string;
  preset: "sample" | "blank";
  onBusy: (next: boolean) => void;
  onError: (message: string) => void;
}): Promise<void> {
  const folder = options.name.trim();
  if (!options.parent || !folder) return;
  options.onBusy(true);
  options.onError("");
  if (!isDesktop) {
    openVault(DEMO_ROOT);
    markOnboardingDone();
    // 浏览器只有内存示例库：直接打开它，指南里的新建/导入在这里不写盘
    await loadInto("开始这里.md");
    options.onBusy(false);
    return;
  }
  const root = join(options.parent, folder);
  try {
    await createFolder(root, root);
    openVault(root);
    markOnboardingDone();
    await scaffold(root, options.preset);
  } catch (err) {
    options.onError(t("notes.onboarding.error", { code: codeOf(err) }));
  } finally {
    options.onBusy(false);
  }
}

/** 首次进入笔记模式的向导：选库 → 预置 → 开始写。 */
export function Onboarding() {
  const [step, setStep] = createSignal<Step>("start");
  const [parent, setParent] = createSignal("");
  const [name, setName] = createSignal("");
  const [preset, setPreset] = createSignal<"sample" | "blank">("sample");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");

  const chooseParent = async () => {
    const picked = await chooseVault();
    if (picked) setParent(picked);
  };

  const create = () =>
    createVault({
      parent: parent(),
      name: name(),
      preset: preset(),
      onBusy: setBusy,
      onError: setError,
    });

  return (
    <div class="nwelcome">
      <div class="nwelcome__card nonboard">
        <span class="nwelcome__icon">
          <IconNote size={22} />
        </span>
        <h1 class="nwelcome__title">{t("notes.onboarding.title")}</h1>
        <p class="nwelcome__body">{t("notes.onboarding.body")}</p>
        <Show when={step() === "start"}>
          <StartStep onNew={() => setStep("new")} />
        </Show>
        <Show when={step() === "new"}>
          <NewStep
            parent={parent()}
            name={name()}
            onChooseParent={() => void chooseParent()}
            onName={setName}
            onBack={() => setStep("start")}
            onNext={() => setStep("preset")}
          />
        </Show>
        <Show when={step() === "preset"}>
          <PresetStep
            preset={preset()}
            error={error()}
            busy={busy()}
            onPreset={setPreset}
            onBack={() => setStep("new")}
            onCreate={() => void create()}
          />
        </Show>
        <p class="nwelcome__hint">{t("notes.onboarding.hint")}</p>
      </div>
    </div>
  );
}
