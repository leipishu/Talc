import { createSignal } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage, CoverIndex, CoverPatchResult } from "../../../ipc";
import { deleteCoverFile, errorText, renameCoverFile } from "./coverActions";

export interface RenameProps {
  root: string;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}

/** 重命名弹层的状态与动作：文件名输入、提交、错误与被嵌套字段挡住的文章。 */
export function useRenameCover(props: RenameProps) {
  const [name, setName] = createSignal(props.image.name);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [blocked, setBlocked] = createSignal<CoverPatchResult[]>([]);

  const confirm = () => {
    setBusy(true);
    setError("");
    setBlocked([]);
    void renameCoverFile(props.root, props.image.path, name())
      .then((result) => {
        if (result.renamed) {
          props.onDone();
          return;
        }
        setBlocked(result.blocked);
        setError(t("covers.renameBlocked"));
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  };

  return { name, setName, busy, error, blocked, confirm };
}

export interface DeleteProps {
  root: string;
  index: CoverIndex;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}

/** 删除弹层的状态与动作：提交删除、错误与被嵌套字段挡住的文章。 */
export function useDeleteCover(props: DeleteProps) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [blocked, setBlocked] = createSignal<CoverPatchResult[]>([]);
  const titles = () =>
    props.image.used_by
      .slice(0, 5)
      .map((path) => props.index.articles.find((item) => item.path === path)?.title || path);

  const confirm = () => {
    setBusy(true);
    setError("");
    setBlocked([]);
    void deleteCoverFile(props.root, props.image.path)
      .then((result) => {
        if (result.deleted) {
          props.onDone();
          return;
        }
        setBlocked(result.blocked);
        setError(t("covers.deleteBlocked"));
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  };

  return { busy, error, blocked, titles, confirm };
}
