import { createSignal } from "solid-js";
import { t } from "../../../i18n";
import { coversImport, type CoverIndex } from "../../../ipc";
import { loadCovers } from "./coverStore";
import { chooseImageFiles, defaultUploadFolder } from "./pickerState";

interface UploadProps {
  root: string;
  index: CoverIndex;
  onClose: () => void;
  onDone: () => void;
}

/** 上传弹层的状态与动作：目标文件夹、批量导入与结果提示。 */
export function useUploadCover(props: UploadProps) {
  const [folder, setFolder] = createSignal(defaultUploadFolder(props.index));
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [done, setDone] = createSignal(0);

  const options = () =>
    props.index.folders.map((item) => ({
      id: item.path,
      label: item.exists ? item.path : `${item.path} (${t("covers.newFolder")})`,
    }));

  const choose = async () => {
    const files = await chooseImageFiles(true);
    if (files.length === 0) return;
    setBusy(true);
    setError("");
    setDone(0);
    try {
      for (const file of files) await coversImport(props.root, file, folder());
      await loadCovers(props.root, true);
      setDone(files.length);
      props.onDone();
    } catch {
      setError(t("covers.uploadFailed"));
    } finally {
      setBusy(false);
    }
  };

  return { folder, setFolder, busy, error, done, options, choose };
}
