import { Show, createEffect, createSignal } from "solid-js";
import { afterGitChange } from "../../app/gitState";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { gitIdentitySet, type RepoInfo } from "../../ipc";
import { errorText } from "../../notes/errors";
import { Button, Input } from "../kit";
import { Checkbox } from "../kit/core/Checkbox";
import { Dialog } from "../kit/overlay/Dialog";
import { isImeKey } from "../../app/ime";

interface Draft {
  name: string;
  email: string;
  global: boolean;
}

function IdentityFields(props: {
  draft: Draft;
  onChange: (next: Draft) => void;
  onSubmit: () => void;
}) {
  const set = (patch: Partial<Draft>) => props.onChange({ ...props.draft, ...patch });
  const onKey = (event: KeyboardEvent) => {
    if (isImeKey(event)) return;
    if (event.key === "Enter") props.onSubmit();
  };
  return (
    <div class="gitdlg">
      <h3 class="gitdlg__title">{t("git.identity")}</h3>
      <p class="gitdlg__hint">{t("git.identityMissing")}</p>
      <label class="gitdlg__field">
        <span>{t("git.identityName")}</span>
        <Input
          value={props.draft.name}
          onInput={(value) => set({ name: value })}
          autofocus
          onKeyDown={onKey}
        />
      </label>
      <label class="gitdlg__field">
        <span>{t("git.identityEmail")}</span>
        <Input
          value={props.draft.email}
          onInput={(value) => set({ email: value })}
          onKeyDown={onKey}
        />
      </label>
      <label class="gitdlg__check">
        <Checkbox
          checked={props.draft.global}
          onChange={(checked) => set({ global: checked })}
          label={t("git.identityGlobal")}
        />
        <span>{t("git.identityGlobal")}</span>
      </label>
    </div>
  );
}

async function saveIdentity(root: string, draft: Draft, onSaved?: () => void): Promise<void> {
  await gitIdentitySet(root, draft.name.trim(), draft.email.trim(), draft.global);
  showToast(t("git.identitySaved"));
  await afterGitChange();
  onSaved?.();
}

/** 提交身份引导：提交前缺 `user.name` / `user.email` 时弹出，保存后回到原操作。 */
export function IdentityDialog(props: {
  open: boolean;
  root: string | null;
  info: RepoInfo | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [draft, setDraft] = createSignal<Draft>({ name: "", email: "", global: false });
  const [busy, setBusy] = createSignal(false);

  createEffect(() => {
    if (!props.open) return;
    setDraft({
      name: props.info?.identity?.name ?? "",
      email: props.info?.identity?.email ?? "",
      global: false,
    });
  });

  const canSave = () =>
    !busy() && draft().name.trim().length > 0 && draft().email.trim().length > 0;

  const save = async (): Promise<void> => {
    const root = props.root;
    if (!root || !canSave()) return;
    setBusy(true);
    try {
      await saveIdentity(root, draft(), props.onSaved);
      props.onClose();
    } catch (error) {
      showToast(t("toast.gitFailed", { reason: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={props.open}>
      <Dialog label={t("git.identity")} size="sm" onClose={props.onClose}>
        <IdentityFields draft={draft()} onChange={setDraft} onSubmit={() => void save()} />
        <footer class="ui-dialog__foot">
          <Button size="sm" appearance="ghost" onClick={props.onClose}>
            {t("git.cancel")}
          </Button>
          <Button size="sm" tone="accent" disabled={!canSave()} onClick={() => void save()}>
            {t("git.identitySave")}
          </Button>
        </footer>
      </Dialog>
    </Show>
  );
}
