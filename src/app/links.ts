import { openExternal } from "../ipc";

const EXTERNAL = /^(https?:|mailto:)/i;

/** 链接一律交给系统浏览器。
 *
 *  WebView 里点 `<a>` 会把整个应用导航走——预览区的链接点一下，编辑器就没了。
 *  这里在捕获阶段拦住所有链接：外链交给系统，站内相对链接也不跳（应用没有路由）。 */
export function installLinkGuard(): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor) return;

    event.preventDefault();
    event.stopPropagation();

    const href = anchor.getAttribute("href") ?? "";
    if (!EXTERNAL.test(href)) return;
    void openExternal(href).catch(() => undefined);
  };

  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);

  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("auxclick", onClick, true);
  };
}
