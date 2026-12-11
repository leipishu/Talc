import { Show, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { closeBlogCreate } from "../../app/create";
import { openWorkspaceAt, pickWorkspace } from "../../app/openWorkspace";
import { showToast } from "../../app/store";
import { locale, t } from "../../i18n";
import { isDesktop, siteCreate } from "../../ipc";
import { errorText } from "../../notes/errors";
import { ConfigStep, FrameworkStep, WhereStep, targetOf, type Draft } from "./BlogSteps";

type Step = "framework" | "where" | "config";

/** 草稿的初值。语言跟着界面走：中文界面建出来的站点默认 `zh-CN`。 */
function emptyDraft(): Draft {
  return {
    framework: "hugo",
    parent: "",
    folder: "my-blog",
    title: "",
    description: "",
    baseUrl: "https://example.com/",
    author: "",
    language: locale() === "zh-CN" ? "zh-CN" : "en-US",
    icon: "",
  };
}

/** 起始文章的日期取本地日期：`YYYY-MM-DD`，时区由这里决定，Rust 不碰时钟。 */
function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 三个步骤的切换。放在组件外是因为它只读状态、不持有状态：
 *  `BlogCreate` 负责"怎么建"，这里负责"现在显示哪一屏"。 */
function Steps(props: {
  step: Step;
  draft: Draft;
  patch: (next: Partial<Draft>) => void;
  busy: boolean;
  error: string;
  onStep: (next: Step) => void;
  onCreate: (skip: boolean) => void;
  onOpen: () => void;
}) {
  return (
    <>
      <Show when={props.step === "framework"}>
        <FrameworkStep
          draft={props.draft}
          patch={props.patch}
          onNext={() => props.onStep("where")}
          onOpen={props.onOpen}
        />
      </Show>
      <Show when={props.step === "where"}>
        <WhereStep
          draft={props.draft}
          patch={props.patch}
          onBack={() => props.onStep("framework")}
          onNext={() => props.onStep("config")}
        />
      </Show>
      <Show when={props.step === "config"}>
        <ConfigStep
          draft={props.draft}
          patch={props.patch}
          busy={props.busy}
          error={props.error}
          onBack={() => props.onStep("where")}
          onCreate={props.onCreate}
        />
      </Show>
    </>
  );
}

/** 从框架新建博客：挑框架 → 放哪儿 → 首次配置 → 建好并进去。
 *
 *  配置里每一项都可以留空，整步也能跳过：跳过就是把所有值当空串交给后端，
 *  后端按框架自己的默认值写。创建失败只影响这一次，错误留在弹窗里。 */
export function BlogCreate() {
  const [step, setStep] = createSignal<Step>("framework");
  const [draft, setDraft] = createStore<Draft>(emptyDraft());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");

  const patch = (next: Partial<Draft>): void => setDraft(next);

  const openExisting = (): void => {
    closeBlogCreate();
    void pickWorkspace("blog").catch(() => showToast(t("launcher.dialogFailed")));
  };

  const create = async (skip: boolean): Promise<void> => {
    const root = targetOf(draft);
    if (!root) return;
    if (!isDesktop) {
      setError(t("toast.noFs"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await siteCreate({
        root,
        framework: draft.framework,
        title: (skip ? "" : draft.title.trim()) || t("create.defaultTitle"),
        description: skip ? "" : draft.description.trim(),
        base_url: skip ? "" : draft.baseUrl.trim(),
        author: skip ? "" : draft.author.trim(),
        language: draft.language,
        date: today(),
        icon: skip || !draft.icon ? null : draft.icon,
      });
      closeBlogCreate();
      await openWorkspaceAt("blog", root);
    } catch (failure) {
      setError(t("create.failed", { reason: errorText(failure) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Steps
      step={step()}
      draft={draft}
      patch={patch}
      busy={busy()}
      error={error()}
      onStep={setStep}
      onCreate={(skip) => void create(skip)}
      onOpen={openExisting}
    />
  );
}
