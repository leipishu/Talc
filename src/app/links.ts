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

    const href = anchor.getAttribute("href") ?? "";
    // 页内锚点（双链 / 脚注）交给组件自己的点击处理：只拦住 WebView 的默认导航，
    // 不阻断冒泡，否则预览里的脚注跳转永远收不到 click。
    if (href.startsWith("#")) {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    event.stopPropagation();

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
