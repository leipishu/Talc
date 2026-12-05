import { Show, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import { loadInto, openVault } from "../io";
import { chooseVault, createFolder, createNoteFile } from "../fs";
import { updateNotesConfig } from "../store/config";
import { markOnboardingDone } from "./store";
import { sampleVault } from "./sample";
import { isDesktop } from "../../ipc";
import { DEMO_ROOT } from "../demo";
import { IconNote } from "../../ui/icons";
import { ImportStep, NewStep, PresetStep, StartStep } from "./OnboardingSteps";
import { useImportFlow } from "./useImportFlow";

type Step = "start" | "new" | "preset" | "import";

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

  const { importing, startImport, openImported } = useImportFlow({
    setError,
    onReady: () => setStep("import"),
  });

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
        <OnboardingHeader />
        <Show when={step() === "start"}>
          <StartStep onNew={() => setStep("new")} onImport={() => void startImport()} />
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
        <Show when={step() === "import" && importing()}>
          {(item) => (
            <ImportStep item={item()} onBack={() => setStep("start")} onOpen={openImported} />
          )}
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
