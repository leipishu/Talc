import { open } from "@tauri-apps/plugin-dialog";
import type { ImageRequest } from "../../app/imageDialog";
import { closeImageDialog } from "../../app/imageDialog";
import type { FeatureMode } from "../../app/features";
import { sessions } from "../../app/modes/store";
import type { AssetDir } from "../../ipc";
import { copyAttachment, siteAssetDirs } from "../../ipc";
import { isDesktop } from "../../ipc/desktop";
import { isRemote } from "../../editor/assets";
import { blogMarkdown, noteMarkdown } from "../../editor/imageMarkdown";
import { notesConfig } from "../../notes/store/config";
import { workspace } from "../../notes/store/workspace";

/** 插入图片的"算账"部分：选文件、问落点、算正文写法、落盘。
 *
 *  和弹窗的渲染分开：这一段全是 I/O 与路径规则，组件那边只管状态与布局。
 *  放在一起会让 `ImageDialog.tsx` 顶到 300 行上限，也不方便单独读。 */

const IMAGE_TYPES = [
  {
    name: "Images",
    extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "ico"],
  },
];

/** 选一张本地图片。浏览器预览里没有文件对话框，直接当作取消。 */
export async function pickImage(): Promise<string | null> {
  if (!isDesktop) return null;
  const picked = await open({ multiple: false, directory: false, filters: IMAGE_TYPES });
  return typeof picked === "string" ? picked : null;
}

/** 当前模式的库根：博客是仓库根，笔记是库根，简单模式没有。 */
export function rootOf(mode: FeatureMode | null): string | null {
  if (!mode) return null;
  if (mode === "notes") return workspace.vault;
  return sessions[mode].root;
}

/** 落点列表：博客按框架问后端；笔记用配置里的附件目录（默认 `assets`）。 */
export async function targetsFor(mode: FeatureMode, root: string): Promise<AssetDir[]> {
  if (mode === "notes") {
    const dir = (notesConfig().attachmentDir || "assets").replace(/\/+$/, "");
    return [{ path: dir, url: `/${dir}`, exists: true, recommended: true }];
  }
  try {
    return await siteAssetDirs(root);
  } catch {
    // 探测失败不该挡住插图：退回库根的 assets
    return [{ path: "assets", url: "/assets", exists: false, recommended: true }];
  }
}

export interface MarkdownArgs {
  mode: FeatureMode;
  root: string | null;
  text: string;
  alt: string;
  dir: AssetDir | undefined;
  absolute: boolean;
}

/** 正文里该写什么。复制失败时把错误码抛给调用方显示。 */
async function markdownFor(args: MarkdownArgs): Promise<string> {
  const alt = args.alt.replace(/[[\]]/g, " ").trim();
  // 网络链接、绝对路径、以及没有库可写的模式：原样引用
  if (args.absolute || !args.root || isRemote(args.text)) {
    return `![${alt}](${args.text})`;
  }
  if (!args.dir) {
    throw Object.assign(new Error("no target dir"), { code: "path.empty" });
  }

  const rel = await copyAttachment(args.root, args.text, args.dir.path);
  // 笔记的惯例是双链嵌入；博客走标准 markdown，框架才认。
  // 两种写法与粘贴共用同一份实现（`editor/imageMarkdown.ts`）。
  return args.mode === "notes"
    ? noteMarkdown(rel, alt)
    : blogMarkdown(rel, { dir: args.dir.path, url: args.dir.url }, alt);
}

/** 落盘 + 写进正文 + 关窗。失败留给调用方显示。 */
export async function commit(req: ImageRequest, args: MarkdownArgs): Promise<void> {
  const markdown = await markdownFor(args);
  req.view.dispatch({
    changes: { from: req.from, to: req.to, insert: markdown },
    selection: { anchor: req.from + markdown.length },
  });
  req.view.focus();
  closeImageDialog();
}
