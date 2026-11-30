import { setThemeCss } from "../app/store";
import { isDesktop, readSiteCss } from "../ipc";

/** Load every stylesheet the open repository ships, so the preview can reuse the
 *  site's own design instead of approximating it. Failure is not fatal: an empty
 *  string simply means the built-in styling stays in charge. */
export async function loadThemeCss(root: string | null): Promise<void> {
  if (!isDesktop || !root) {
    setThemeCss("");
    return;
  }
  try {
    const assets = await readSiteCss(root);
    setThemeCss(assets.map((asset) => asset.css).join("\n"));
  } catch {
    setThemeCss("");
  }
}

const CONTAINERS: Record<string, string> = {
  vitepress: "vp-doc",
  astro: "prose",
  docusaurus: "theme-doc-markdown markdown",
  vuepress: "theme-default-content content__default",
};

export function containerClass(siteId: string | undefined): string {
  return (siteId && CONTAINERS[siteId]) || "post-content";
}
