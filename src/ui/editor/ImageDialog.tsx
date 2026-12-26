import { Show, createEffect, createSignal } from "solid-js";
import { currentMode } from "../../app/modes/store";
import { closeImageDialog, imageRequest } from "../../app/imageDialog";
import { deleteImage, deletableFile } from "../../app/imageDelete";
import type { ImageRequest } from "../../app/imageDialog";
import type { FeatureMode } from "../../app/features";
import type { AssetDir } from "../../ipc";
import { isDesktop } from "../../ipc/desktop";
import { t } from "../../i18n";
import { decodeUrl, isRemote } from "../../editor/assets";
import { notePathReader } from "../../editor/notePath";
import { Button } from "../kit/core/Button";
import { Field } from "../kit/core/Field";
import { Input } from "../kit/core/Input";
import { Dialog } from "../kit/overlay/Dialog";
import { Select } from "../Select";
import { DialogFooter } from "./ImageFooter";
import { commit, pickImage, rootOf, targetsFor } from "./imagePlan";
import { isImeKey } from "../../app/ime";

/** 插入 / 修改一张图片。
 *
 *  两条来源、两套落点：
 *  - 网络链接：原样写进正文，不碰磁盘。
 *  - 本地文件：博客必须复制进仓库的静态目录（构建后才会被拷进产物），
 *    笔记复制进库根的附件目录；笔记另外允许直接用绝对路径——文件被移动、
 *    改名或换台机器就会失效，所以只在勾选后出现，并且把风险写在旁边。
 *
 *  弹窗挂在 `App` 上（`chunk:image`），不依赖任何一个模式的面板树。 */

/** 表单字段：来源、替代文字、落点、绝对路径开关。 */
function useImageFields(src: string, alt: string, mode: FeatureMode | null, root: string | null) {
  const [source, setSource] = createSignal(src);
  const [altText, setAlt] = createSignal(alt);
  const [targets, setTargets] = createSignal<AssetDir[]>([]);
  const [dirPath, setDirPath] = createSignal("");
  const [absolute, setAbsolute] = createSignal(false);
  const [error, setError] = createSignal("");

  createEffect(() => {
    if (!root || !mode) return;
    void targetsFor(mode, root).then((list) => {
      setTargets(list);
      setDirPath(list.find((item) => item.recommended)?.path ?? list[0]?.path ?? "");
    });
  });

  const local = () => source().trim() !== "" && !isRemote(source().trim());
  const target = () => targets().find((item) => item.path === dirPath());
  const prefix = () => `${target()?.url ?? ""}/`;

  return {
    root,
    mode,
    source,
    setSource,
    alt: altText,
    setAlt,
    targets,
    dirPath,
    setDirPath,
    absolute,
    setAbsolute,
    error,
    setError,
    local,
    target,
    prefix,
  };
}

/** 表单动作：挑文件、提交。 */
function useImageActions(args: {
  req: ImageRequest;
  mode: FeatureMode | null;
  root: string | null;
  form: ReturnType<typeof useImageFields>;
  file: () => string | null;
}) {
  const { req, mode, root, form, file } = args;
  const [busy, setBusy] = createSignal(false);

  const browse = async (): Promise<void> => {
    const picked = await pickImage();
    if (!picked) return;
    form.setSource(picked);
    form.setAbsolute(false);
    form.setError("");
  };

  const submit = async (): Promise<void> => {
    if (busy()) return;
    const text = form.source().trim();
    if (!text) {
      form.setError(t("image.needSource"));
      return;
    }
    // 原样提交解码前的那一条：界面上是给人看的，正文里存的是真实地址
    const src = req.src && text === decodeUrl(req.src) ? req.src : text;
    setBusy(true);
    form.setError("");
    try {
      await commit(req, {
        mode: mode ?? "simple",
        root,
        text: src,
        alt: form.alt(),
        dir: form.target(),
        absolute: form.absolute(),
      });
    } catch (cause) {
      const code = (cause as { code?: string }).code ?? "unknown";
      form.setError(t("image.copyFailed", { code }));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (withFile: boolean): Promise<void> => {
    await deleteImage({
      view: req.view,
      from: req.from,
      to: req.to,
      file: withFile ? file() : null,
      root,
    });
    closeImageDialog();
  };

  return { busy, browse, submit, remove };
}

/** 这条引用背后有没有可删的库内文件。决定"连文件一起删"出不出现。 */
function useDeletableFile(req: ImageRequest, root: string | null) {
  const [file, setFile] = createSignal<string | null>(null);
  createEffect(() => {
    if (!req.src) return;
    const base = req.view.state.facet(notePathReader)();
    void deletableFile(root, req.src, { base }).then(setFile);
  });
  return file;
}

type Form = ReturnType<typeof useImageFields> & ReturnType<typeof useImageActions>;

function SourceFields(props: { form: Form }) {
  const form = props.form;
  return (
    <>
      <Field label={t("image.source")} hint={t("image.sourceHint")} stack>
        <div class="imgd__row">
          <Input
            value={form.source()}
            placeholder={t("image.placeholder")}
            autofocus
            onInput={(value) => {
              form.setSource(value);
              form.setError("");
            }}
            onKeyDown={(event) => {
              if (isImeKey(event)) return;
              if (event.key === "Enter") void form.submit();
            }}
          />
          <Button size="sm" disabled={!isDesktop} onClick={() => void form.browse()}>
            {t("image.browse")}
          </Button>
        </div>
      </Field>

      <Field label={t("image.alt")} hint={t("image.altHint")} stack>
        {/* 同一套行容器：输入框撑满，右边留和左边一样的边距 */}
        <div class="imgd__row">
          <Input value={form.alt()} onInput={form.setAlt} />
        </div>
      </Field>
    </>
  );
}

function TargetFields(props: { form: Form }) {
  const form = props.form;
  return (
    <>
      <Show when={form.local() && !form.absolute() && form.root}>
        <Field
          label={t("image.target")}
          hint={
            form.mode === "notes"
              ? t("image.targetHintNotes", { dir: form.dirPath() })
              : t("image.targetHint", { url: form.prefix() })
          }
        >
          <Select
            label={t("image.target")}
            value={form.dirPath()}
            options={form.targets().map((item) => ({
              id: item.path,
              label: [
                item.path,
                item.exists ? t("image.dirExisting") : t("image.dirNew"),
                item.recommended ? t("image.dirRecommended") : "",
              ]
                .filter(Boolean)
                .join(" · "),
            }))}
            onChange={form.setDirPath}
          />
        </Field>
      </Show>

      <Show when={form.mode === "notes"}>
        <label class="imgd__check">
          <input
            type="checkbox"
            checked={form.absolute()}
            onChange={(event) => form.setAbsolute(event.currentTarget.checked)}
          />
          <span>{t("image.absolute")}</span>
        </label>
      </Show>

      <Show when={form.absolute()}>
        <p class="imgd__note">{t("image.absoluteWarn")}</p>
      </Show>

      <Show when={!form.root}>
        <p class="imgd__note">{t("image.noRoot")}</p>
      </Show>
    </>
  );
}

function ImageForm(props: { req: ImageRequest; mode: FeatureMode | null; root: string | null }) {
  // 地址按可读形式填进输入框（图床的 %E9… 解成中文）；写回时再换回原样，
  // 用户没改这一格就不该顺手改写他的链接
  const fields = useImageFields(decodeUrl(props.req.src), props.req.alt, props.mode, props.root);
  const file = useDeletableFile(props.req, props.root);
  const actions = useImageActions({
    req: props.req,
    mode: props.mode,
    root: props.root,
    form: fields,
    file,
  });
  const form: Form = { ...fields, ...actions };

  return (
    <>
      <div class="sheet__body">
        <div class="sheet__rows">
          <SourceFields form={form} />
          <TargetFields form={form} />
          <Show when={form.error()}>
            <p class="imgd__note is-error">{form.error()}</p>
          </Show>
        </div>
      </div>

      <DialogFooter
        canDelete={props.req.src !== ""}
        file={file()}
        busy={form.busy()}
        initialConfirm={props.req.intent === "delete"}
        onInsert={() => void form.submit()}
        onDelete={(withFile) => void form.remove(withFile)}
      />
    </>
  );
}

export function ImageDialog() {
  const req = imageRequest();
  if (!req) return null;
  const mode = currentMode();

  return (
    <Dialog label={t("image.title")} size="md" onClose={closeImageDialog}>
      <header class="sheet__head">
        <h2>
          {req.intent === "delete"
            ? t("image.delete")
            : req.src
              ? t("image.editTitle")
              : t("image.title")}
        </h2>
      </header>
      <ImageForm req={req} mode={mode} root={rootOf(mode)} />
    </Dialog>
  );
}
