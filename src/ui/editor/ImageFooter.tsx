import { Show, createSignal } from "solid-js";
import { closeImageDialog } from "../../app/imageDialog";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";

/** 底部：插入 / 取消，外加删除。删除要在原地问一次"文件要不要一起删"，
 *  再开一个确认弹窗只会叠两层遮罩。 */
export function DialogFooter(props: {
  canDelete: boolean;
  file: string | null;
  busy: boolean;
  initialConfirm: boolean;
  onInsert: () => void;
  onDelete: (withFile: boolean) => void;
}) {
  const [confirming, setConfirming] = createSignal(props.initialConfirm);

  return (
    <Show
      when={confirming()}
      fallback={
        <footer class="ui-dialog__foot">
          <Show when={props.canDelete}>
            <Button size="sm" appearance="ghost" tone="danger" onClick={() => setConfirming(true)}>
              {t("image.delete")}
            </Button>
          </Show>
          <Button size="sm" onClick={closeImageDialog}>
            {t("image.cancel")}
          </Button>
          <Button size="sm" tone="accent" disabled={props.busy} onClick={props.onInsert}>
            {t("image.insert")}
          </Button>
        </footer>
      }
    >
      <footer class="ui-dialog__foot">
        <span class="imgd__note">
          {props.file ? t("image.deleteAsk") : t("image.deleteAskRef")}
        </span>
        <Button size="sm" onClick={() => setConfirming(false)}>
          {t("image.cancel")}
        </Button>
        <Button size="sm" tone="danger" appearance="ghost" onClick={() => props.onDelete(false)}>
          {t("image.deleteRef")}
        </Button>
        <Show when={props.file}>
          <Button size="sm" tone="danger" onClick={() => props.onDelete(true)}>
            {t("image.deleteFile")}
          </Button>
        </Show>
      </footer>
    </Show>
  );
}
