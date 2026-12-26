import { Show, createEffect, createSignal } from "solid-js";
import { t } from "../../i18n";
import { Button, Input } from "../kit";
import { Dialog } from "../kit/overlay/Dialog";
import { isImeKey } from "../../app/ime";

export interface PromptSpec {
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
}

/** 单输入框对话框：创建/重命名分支、设置上游、新建标签都用它。 */
export function PromptDialog(props: {
  spec: PromptSpec | null;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const [value, setValue] = createSignal("");
  createEffect(() => {
    if (props.spec) setValue(props.spec.initial ?? "");
  });

  const submit = () => {
    const clean = value().trim();
    if (clean) props.onSubmit(clean);
  };

  return (
    <Show when={props.spec}>
      {(spec) => (
        <Dialog label={spec().title} size="sm" onClose={props.onCancel}>
          <div class="gitdlg">
            <h3 class="gitdlg__title">{spec().title}</h3>
            <label class="gitdlg__field">
              <span>{spec().label}</span>
              <Input
                value={value()}
                placeholder={spec().placeholder ?? ""}
                onInput={setValue}
                autofocus
                onKeyDown={(event) => {
                  if (isImeKey(event)) return;
                  if (event.key === "Enter") submit();
                }}
              />
            </label>
          </div>
          <footer class="ui-dialog__foot">
            <Button size="sm" appearance="ghost" onClick={props.onCancel}>
              {t("git.cancel")}
            </Button>
            <Button size="sm" tone="accent" disabled={!value().trim()} onClick={submit}>
              {spec().confirmLabel ?? t("git.ok")}
            </Button>
          </footer>
        </Dialog>
      )}
    </Show>
  );
}
