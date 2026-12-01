import { createResource } from "solid-js";
import { detectSite, isDesktop, listTree, type SiteProfile, type VaultNode } from "../ipc";
import { currentMode, sessions } from "./modes/store";
import { bumpFs } from "./store";

export interface VaultData {
  root: string;
  nodes: VaultNode[];
  site: SiteProfile | null;
}

async function load(root: string | null): Promise<VaultData | null> {
  if (!isDesktop || !root) return null;
  const [nodes, site] = await Promise.all([listTree(root, 4), detectSite(root)]);
  return { root, nodes, site };
}

/** 只跟随当前模式的根目录；切模式即重新探测，不会串仓库。 */
const [vault, { refetch }] = createResource(() => {
  const id = currentMode();
  return id ? sessions[id].root : null;
}, load);

export { vault };

/** 新建 / 改名 / 删除之后都得叫一次，否则侧栏还是旧树。 */
export function refreshVault(): void {
  bumpFs();
  void refetch();
}
