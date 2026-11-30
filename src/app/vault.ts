import { createResource } from "solid-js";
import { detectSite, isDesktop, listTree, type SiteProfile, type VaultNode } from "../ipc";
import { vaultRoot } from "./store";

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

export const [vault] = createResource(vaultRoot, load);
