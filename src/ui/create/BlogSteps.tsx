import { Show } from "solid-js";
import { open } from "@tauri-apps/plugin-dialog";
import { t } from "../../i18n";
import { absoluteOf } from "../../app/paths";
import { Button } from "../kit/core/Button";
import { Field } from "../kit/core/Field";
import { Select } from "../Select";
import { IconFolder } from "../icons";
import { FRAMEWORKS, type FrameworkId } from "./frameworks";

/** 向导里的草稿。框架一旦选定就不再为空（默认 hugo），所以这里没有 `null`。 */
export interface Draft {
  framework: FrameworkId;
  parent: string;
  folder: string;
  title: string;
  description: string;
  baseUrl: string;
  author: string;
  language: string;
  icon: string;
}

export interface StepProps {
  draft: Draft;
  patch: (next: Partial<Draft>) => void;
}

/** 表单里的输入统一撑满一行：`.ui-field` 是横排的，控件默认只有内容宽度。
 *  写成内联样式而不是加一条 CSS：样式棘轮只允许类名与声明数变小。 */
const FULL = { width: "100%" } as const;

/** 错误行：全局没有 danger 色的正文类，颜色直接取令牌。 */
const DANGER = { color: "var(--danger)" } as const;

const LANGUAGES = [
  { id: "zh-CN", label: "简体中文" },
  { id: "en-US", label: "English" },
];

export function targetOf(draft: Draft): string {
  const folder = draft.folder.trim();
  if (!draft.parent || !folder) return "";
  return absoluteOf(draft.parent, folder);
}

/** 第一步：挑框架。品牌色只用在图标上，卡片本身仍然是界面的一套颜色。 */
export function FrameworkStep(props: StepProps & { onNext: () => void; onOpen: () => void }) {
  return (
    <>
      <p class="empty__text">{t("create.frameworkBody")}</p>
      <div class="sheet__rows">
        {FRAMEWORKS.map((item) => (
          <button
            class="ocard"
            onClick={() => {
              props.patch({ framework: item.id, folder: item.slug });
              props.onNext();
            }}
          >
            <span class="ocard__icon" style={{ color: item.color }}>
              {item.icon({ size: 16 })}
            </span>
            <span class="single__hint">
              <span class="ocard__label">{item.name}</span>
              <br />
              {item.hint()}
            </span>
            <span class="ocard__action">{item.marker}</span>
          </button>
        ))}
        <button class="ocard ocard--new" onClick={props.onOpen}>
          <IconFolder size={13} />
          {t("create.openExisting")}
        </button>
      </div>
    </>
  );
}

/** 第二步：放哪儿、叫什么。父目录只存路径，名字单独一个字段——
 *  名字同时是目录名与配置里的站点名，两处必须能对上。 */
export function WhereStep(props: StepProps & { onBack: () => void; onNext: () => void }) {
  const chooseParent = async (): Promise<void> => {
    const picked = await open({ directory: true, multiple: false });
    if (typeof picked === "string") props.patch({ parent: picked });
  };

  return (
    <>
      <div class="sheet__rows">
        <Field label={t("create.where")}>
          <Button onClick={() => void chooseParent()}>
            <IconFolder size={12} />
            <span>{t("create.chooseParent")}</span>
          </Button>
        </Field>
        <span class="wcard__path">{props.draft.parent || t("create.noParent")}</span>
        <Field label={t("create.folder")}>
          <input
            class="ui-input"
            style={FULL}
            value={props.draft.folder}
            placeholder={t("create.folderPlaceholder")}
            onInput={(event) => props.patch({ folder: event.currentTarget.value })}
          />
        </Field>
        <span class="wcard__path">{targetOf(props.draft)}</span>
      </div>
      <footer class="sheet__head">
        <Button onClick={props.onBack}>{t("create.back")}</Button>
        <Button tone="accent" disabled={!targetOf(props.draft)} onClick={() => props.onNext()}>
          {t("create.next")}
        </Button>
      </footer>
    </>
  );
}

/** 站点基本信息。四个长字段竖排（标签在上、输入框占满一行）——
 *  横排时控件宽度跟着内容走，四个框会参差不齐。 */
function Basics(props: StepProps) {
  const row = (
    label: string,
    key: "title" | "description" | "baseUrl" | "author",
    placeholder?: string,
  ) => (
    <Field label={label} stack>
      <input
        class="ui-input"
        style={FULL}
        value={props.draft[key]}
        placeholder={placeholder}
        onInput={(event) => props.patch({ [key]: event.currentTarget.value })}
      />
    </Field>
  );

  return (
    <>
      {row(t("config.term.title"), "title", t("create.defaultTitle"))}
      {row(t("config.term.description"), "description")}
      {row(t("config.term.baseurl"), "baseUrl")}
      {row(t("config.term.author"), "author")}
      <Field label={t("config.term.language")}>
        <Select
          label={t("config.term.language")}
          value={props.draft.language}
          options={LANGUAGES}
          onChange={(id) => props.patch({ language: id })}
        />
      </Field>
    </>
  );
}

/** 图标：只复制，不裁剪。选完把路径显示出来——用户要知道拿的是哪一张。 */
function IconPick(props: StepProps) {
  const pick = async (): Promise<void> => {
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "svg", "webp", "ico"] }],
    });
    if (typeof picked === "string") props.patch({ icon: picked });
  };

  return (
    <>
      <Field label={t("config.term.logo")} hint={t("create.iconHint")}>
        <Button onClick={() => void pick()}>{t("create.pickIcon")}</Button>
        <Show when={props.draft.icon}>
          <Button appearance="ghost" onClick={() => props.patch({ icon: "" })}>
            {t("create.clearIcon")}
          </Button>
        </Show>
      </Field>
      <span class="wcard__path">{props.draft.icon || t("create.noIcon")}</span>
    </>
  );
}

/** 第三步：首次配置。每一项都能留空——留空就按框架默认值写，
 *  不想填的人按"跳过配置"直接建。 */
export function ConfigStep(
  props: StepProps & {
    busy: boolean;
    error: string;
    onBack: () => void;
    onCreate: (skip: boolean) => void;
  },
) {
  return (
    <>
      <p class="empty__text">{t("create.configBody")}</p>
      <div class="sheet__rows">
        <Basics draft={props.draft} patch={props.patch} />
        <IconPick draft={props.draft} patch={props.patch} />
        <Show when={props.error}>
          <p class="empty__text" style={DANGER}>
            {props.error}
          </p>
        </Show>
      </div>
      <footer class="sheet__head">
        <Button onClick={props.onBack} disabled={props.busy}>
          {t("create.back")}
        </Button>
        <Button onClick={() => props.onCreate(true)} disabled={props.busy}>
          {t("create.skipConfig")}
        </Button>
        <Button tone="accent" onClick={() => props.onCreate(false)} disabled={props.busy}>
          {props.busy ? t("create.creating") : t("create.create")}
        </Button>
      </footer>
    </>
  );
}
