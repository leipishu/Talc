import { open } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { coversImport, type ArticleCover, type CoverImage, type CoverIndex } from "../../../ipc";
import { assignOne, refuseText } from "./coverActions";
export { orderedImages, remoteSelection } from "./coverRules";
import { coverSrc, repoSrc } from "./coverDisplay";
import { loadCovers } from "./coverStore";

/** 封面选择器的状态换算与小动作。组件只负责画，选择、排序、上传与写回都在这里。 */

export interface Selection {
  /** 写进 frontmatter 的值：仓库封面用站点 URL，图床封面用 URL。 */
  value: string;
  /** 预览地址。 */
  src: string;
  /** 给人看的名字（相对路径或 URL）。 */
  label: string;
}

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "avif", "gif"];

export function selectionOfImage(image: CoverImage): Selection {
  return { value: image.url, src: repoSrc(image.path), label: image.path };
}

export function initialSelection(article: ArticleCover): Selection | null {
  const cover = article.explicit ?? article.convention;
  if (!cover) return null;
  const value = cover.kind === "remote" ? cover.resolved : (cover.url ?? cover.raw);
  return { value, src: coverSrc(cover) ?? "", label: cover.resolved };
}

export function defaultFolder(index: CoverIndex, article: ArticleCover): string {
  const preferred = article.recommended_folder;
  if (preferred && index.folders.some((folder) => folder.path === preferred)) return preferred;
  const withImages = index.folders.find((folder) => folder.images.length > 0);
  return withImages?.path ?? index.folders[0]?.path ?? "";
}

/** 上传落点：优先已有图片的文件夹，其次已存在的目录，最后退回第一个候选。 */
export function defaultUploadFolder(index: CoverIndex): string {
  const withImages = index.folders.find((folder) => folder.images.length > 0);
  if (withImages) return withImages.path;
  const existing = index.folders.find((folder) => folder.exists);
  return existing?.path ?? index.folders[0]?.path ?? "";
}

function dialogFilter() {
  return { name: "Images", extensions: IMAGE_EXTENSIONS };
}

export async function chooseImageFiles(multiple: boolean): Promise<string[]> {
  const picked: unknown = await open({ multiple, directory: false, filters: [dialogFilter()] });
  if (typeof picked === "string") return [picked];
  return Array.isArray(picked)
    ? picked.filter((item): item is string => typeof item === "string")
    : [];
}

/** 组内可表单写回的封面字段（非点分路径）。 */
export function writableFieldsOf(index: CoverIndex, article: ArticleCover): string[] {
  const group = index.groups.find((item) => item.id === article.group);
  return (group?.cover_fields ?? ["cover"]).filter((field) => !field.includes("."));
}

export function folderOptionsOf(index: CoverIndex): { id: string; label: string }[] {
  return index.folders.map((item) => ({
    id: item.path,
    label: item.images.length > 0 ? `${item.path} · ${item.images.length}` : item.path,
  }));
}

export interface UploadArgs {
  root: string;
  folder: string;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
  onPicked: (image: CoverImage) => void;
}

/** 选一张本地图片导入当前文件夹，并把它设为当前候选。 */
export async function runUpload(args: UploadArgs): Promise<void> {
  const files = await chooseImageFiles(false);
  const file = files[0];
  if (!file) return;
  args.setBusy(true);
  args.setError("");
  try {
    const image = await coversImport(args.root, file, args.folder);
    await loadCovers(args.root, true);
    args.onPicked(image);
  } catch {
    args.setError(t("covers.uploadFailed"));
  } finally {
    args.setBusy(false);
  }
}

export interface ApplyArgs {
  root: string;
  article: ArticleCover;
  field: string;
  selection: Selection;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
  onApplied: () => void;
}

/** 应用所选封面：写前检查字段、脏缓冲与拒绝原因，成功后刷新索引并通知调用方。 */
export async function runApply(args: ApplyArgs): Promise<void> {
  if (!args.field) {
    args.setError(t("covers.noWritableField"));
    return;
  }
  args.setBusy(true);
  args.setError("");
  try {
    const result = await assignOne(args.root, args.article, args.field, args.selection.value);
    if (!result.applied) {
      args.setError(refuseText(result.reason));
      return;
    }
    args.onApplied();
  } catch {
    args.setError(t("covers.writeFailed"));
  } finally {
    args.setBusy(false);
  }
}
