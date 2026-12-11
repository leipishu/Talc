import { Show, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import { loadInto, openVault } from "../io";
import { chooseVault, createFolder, createNoteFile } from "../fs";
import { DEFAULT_CONFIG, updateNotesConfig } from "../store/config";
import { markOnboardingDone } from "./store";
import { sampleVault } from "./sample";
import { isDesktop } from "../../ipc";
import { DEMO_ROOT } from "../demo";
import { IconNote } from "../../ui/icons";
import { Button } from "../../ui/kit/core/Button";
import { ConfigStep, ImportStep, NewStep, PresetStep, StartStep } from "./OnboardingSteps";
import type { ImportState, VaultConfig } from "./OnboardingSteps";
import { useImportFlow } from "./useImportFlow";
import { codeOf, errorText } from "../errors";

type Step = "start" | "new" | "preset" | "config" | "import";

function join(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${separator}${name}`;
}

/** 目录与视图：只取建库时该定的那几项，其余沿用默认值。 */
function initialConfig(): VaultConfig {
  return {
    dailyDir: DEFAULT_CONFIG.dailyDir,
    templateDir: DEFAULT_CONFIG.templateDir,
    attachmentDir: DEFAULT_CONFIG.attachmentDir,
    notesView: DEFAULT_CONFIG.notesView,
  };
}

async function scaffold(
  root: string,
  preset: "sample" | "blank",
  config: VaultConfig,
): Promise<void> {
  if (preset === "blank") {
    updateNotesConfig(config);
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
  // 示例库自带的目录先写，用户在向导里填的覆盖它：填了就该以填的为准
  updateNotesConfig({ ...sample.config, ...config });
  await loadInto(sample.start);
}

async function createVault(options: {
  parent: string;
  name: string;
  preset: "sample" | "blank";
  config: VaultConfig;
  onBusy: (next: boolean) => void;
  onError: (message: string) => void;
  onDone: () => void;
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
    options.onDone();
    return;
  }
  const root = join(options.parent, folder);
  try {
    await createFolder(root, root);
    openVault(root);
    markOnboardingDone();
    await scaffold(root, options.preset, options.config);
    options.onDone();
  } catch (err) {
    options.onError(t("notes.onboarding.error", { reason: errorText(err) }));
  } finally {
    options.onBusy(false);
  }
}

function OnboardingHeader() {
  return (
    <>
      <span class="nwelcome__icon">
        <IconNote size={22} />
      </span>
      <h1 class="nwelcome__title">{t("notes.onboarding.title")}</h1>
      <p class="nwelcome__body">{t("notes.onboarding.body")}</p>
    </>
  );
}

/** 向导的全部可读状态与动作。步骤组件只认这一份，不再各自记住"上一步是谁"。 */
interface Wizard {
  step: () => Step;
  goto: (next: Step) => void;
  parent: () => string;
  name: () => string;
  preset: () => "sample" | "blank";
  config: () => VaultConfig;
  busy: () => boolean;
  error: () => string;
  importing: () => ImportState | null;
  setName: (value: string) => void;
  setPreset: (next: "sample" | "blank") => void;
  patchConfig: (next: Partial<VaultConfig>) => void;
  chooseParent: () => void;
  startImport: () => void;
  openImported: () => void;
  create: (skip: boolean) => void;
  cancel?: () => void;
}

function Steps(props: { w: Wizard }) {
  const w = props.w;
  return (
    <>
      <Show when={w.step() === "start"}>
        <StartStep onNew={() => w.goto("new")} onImport={w.startImport} />
        <Show when={w.cancel}>
          <div class="nonboard__actions">
            <Button appearance="ghost" onClick={w.cancel}>
              {t("notes.onboarding.cancel")}
            </Button>
          </div>
        </Show>
      </Show>
      <Show when={w.step() === "new"}>
        <NewStep
          parent={w.parent()}
          name={w.name()}
          onChooseParent={w.chooseParent}
          onName={w.setName}
          onBack={() => w.goto("start")}
          onNext={() => w.goto("preset")}
        />
      </Show>
      <Show when={w.step() === "import" && w.importing()}>
        {(item) => (
          <ImportStep item={item()} onBack={() => w.goto("start")} onOpen={w.openImported} />
        )}
      </Show>
      <Show when={w.step() === "preset"}>
        <PresetStep
          preset={w.preset()}
          onPreset={w.setPreset}
          onBack={() => w.goto("new")}
          onNext={() => w.goto("config")}
        />
      </Show>
      <Show when={w.step() === "config"}>
        <ConfigStep
          config={w.config()}
          onConfig={w.patchConfig}
          busy={w.busy()}
          error={w.error()}
          onBack={() => w.goto("preset")}
          onCreate={w.create}
          onCancel={w.cancel}
        />
      </Show>
    </>
  );
}

/** 建库向导：选库 → 预置 → 目录与视图 → 开始写。
 *
 *  `onCancel` / `onDone` 只有"已经有一个库、又想再建一个"时才给：那时向导
 *  盖在原来的库上，取消要能退回去。首次进入没有可退的地方，两个都不传。 */
export function Onboarding(props: { onCancel?: () => void; onDone?: () => void }) {
  const [step, setStep] = createSignal<Step>("start");
  const [parent, setParent] = createSignal("");
  const [name, setName] = createSignal("");
  const [preset, setPreset] = createSignal<"sample" | "blank">("sample");
  const [config, setConfig] = createSignal<VaultConfig>(initialConfig());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");

  const chooseParent = () => {
    void chooseVault().then((picked) => {
      if (picked) setParent(picked);
    });
  };

  const { importing, startImport, openImported } = useImportFlow({
    setError,
    onReady: () => setStep("import"),
  });

  const wizard: Wizard = {
    step,
    goto: setStep,
    parent,
    name,
    preset,
    config,
    busy,
    error,
    importing,
    setName,
    setPreset,
    patchConfig: (next) => setConfig({ ...config(), ...next }),
    chooseParent,
    startImport: () => void startImport(),
    openImported,
    create: (skip) =>
      void createVault({
        parent: parent(),
        name: name(),
        preset: preset(),
        config: skip ? initialConfig() : config(),
        onBusy: setBusy,
        onError: setError,
        onDone: () => props.onDone?.(),
      }),
    cancel: props.onCancel,
  };

  return (
    <div class="nwelcome">
      <div class="nwelcome__card nonboard">
        <OnboardingHeader />
        <Steps w={wizard} />
        <p class="nwelcome__hint">{t("notes.onboarding.hint")}</p>
      </div>
    </div>
  );
}
