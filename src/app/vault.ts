import { createResource } from "solid-js";
import { detectSite, isDesktop, listTree, type SiteProfile, type VaultNode } from "../ipc";

export interface VaultData {
  root: string;
  nodes: VaultNode[];
  site: SiteProfile | null;
}

const params = new URLSearchParams(window.location.search);
const requested = params.get("vault");

/** Opening a folder through a native dialog lands in a later step; until then a
 *  `?vault=` parameter lets the desktop build point at a real repository. */
export const vaultRoot = requested && requested.trim() ? requested.trim() : null;

async function load(): Promise<VaultData | null> {
  if (!isDesktop || !vaultRoot) return null;
  const [nodes, site] = await Promise.all([listTree(vaultRoot, 4), detectSite(vaultRoot)]);
  return { root: vaultRoot, nodes, site };
}

export const [vault] = createResource(load);
