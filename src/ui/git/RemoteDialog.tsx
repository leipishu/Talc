import { Show, createEffect, createSignal } from "solid-js";
import { t } from "../../i18n";
import { Button, Input } from "../kit";
import { Dialog } from "../kit/overlay/Dialog";
import { isImeKey } from "../../app/ime";

/** 添加远程：名称 + 地址两个字段。 */
export function RemoteDialog(props: {
  open: boolean;
  onCancel: () => void;
  onSubmit: (name: string, url: string) => void;
}) {
  const [name, setName] = createSignal("origin");
  const [url, setUrl] = createSignal("");

  createEffect(() => {
    if (props.open) {
      setName("origin");
      setUrl("");
    }
  });

  const ready = () => name().trim().length > 0 && url().trim().length > 0;
  const submit = () => {
    if (ready()) props.onSubmit(name().trim(), url().trim());
  };

  return (
    <Show when={props.open}>
      <Dialog label={t("git.addRemote")} size="sm" onClose={props.onCancel}>
        <div class="gitdlg">
          <h3 class="gitdlg__title">{t("git.addRemote")}</h3>
          <label class="gitdlg__field">
            <span>{t("git.remoteName")}</span>
            <Input value={name()} onInput={setName} autofocus />
          </label>
          <label class="gitdlg__field">
            <span>{t("git.remoteUrl")}</span>
            <Input
              value={url()}
              placeholder="https://github.com/you/repo.git"
              onInput={setUrl}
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
          <Button size="sm" tone="accent" disabled={!ready()} onClick={submit}>
            {t("git.ok")}
          </Button>
        </footer>
      </Dialog>
    </Show>
  );
}
