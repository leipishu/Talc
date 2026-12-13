import { createResource } from "solid-js";
import {
  detectSite,
  isDesktop,
  listTree,
  siteAssetDirs,
  type AssetDir,
  type SiteProfile,
  type VaultNode,
} from "../ipc";
import { currentMode, sessions } from "./modes/store";
import { bumpFs } from "./store";

export interface VaultData {
  root: string;
  nodes: VaultNode[];
  site: SiteProfile | null;
  /** 图片落点。正文里的 `/images/x.png` 是站点根路径，本地预览得映射回
   *  `static/images/x.png` 这样的真实目录——映射由 Rust 按框架给，前端不猜。 */
  assets: AssetDir[];
}

async function load(root: string | null): Promise<VaultData | null> {
  if (!isDesktop || !root) return null;
  const [nodes, site, assets] = await Promise.all([
    listTree(root, 4),
    detectSite(root),
    // 探测失败不该让整个库打不开：没有映射最多是图片预览不出来
    siteAssetDirs(root).catch(() => []),
  ]);
  return { root, nodes, site, assets };
}

/** 只跟随当前模式的根目录；切模式即重新探测，不会串仓库。
 *  简单模式没有工作区（它的根只是文件的父目录），不必去遍历一棵树。 */
const [vault, { refetch }] = createResource(() => {
  const id = currentMode();
  return id && id !== "simple" ? sessions[id].root : null;
}, load);

export { vault };

/** 新建 / 改名 / 删除之后都得叫一次，否则侧栏还是旧树。 */
export function refreshVault(): void {
  bumpFs();
  void refetch();
}
