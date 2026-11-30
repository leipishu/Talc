import { createResource } from "solid-js";
import { detectSite, isDesktop, listTree, type SiteProfile, type VaultNode } from "../ipc";
import { currentMode, sessions } from "./modes/store";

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
export const [vault] = createResource(() => {
  const id = currentMode();
  return id ? sessions[id].root : null;
}, load);
