import { openExternal } from "../ipc";

const EXTERNAL = /^(https?:|mailto:)/i;

/** 文档里的外链：Ctrl/Cmd+左键或中键交给系统浏览器。
 *
 *  WebView 里点 `<a>` 会把整个应用导航走——预览区的链接点一下，编辑器就没了。
 *  这里在捕获阶段拦住所有链接：普通左键只吞掉默认导航，不抢浏览器；站内相对
 *  链接也不跳（应用没有路由）。悬停名片这类临时 UI 用 `data-link-open="plain"`
 *  显式保留"点一下就打开"。 */
export function installLinkGuard(): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor) return;

    const href = anchor.getAttribute("href") ?? "";
    // 表格里的链接自带处理器（改地址 / 跳双链 / Ctrl 打开外链）。这里只吞掉
    // WebView 的默认导航，不能再 stopPropagation，否则表格的 click 永远收不到。
    if (anchor.dataset.talcLink === "table") {
      event.preventDefault();
      return;
    }
    // 页内锚点（双链 / 脚注）交给组件自己的点击处理：只拦住 WebView 的默认导航，
    // 不阻断冒泡，否则预览里的脚注跳转永远收不到 click。
    if (href.startsWith("#")) {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!EXTERNAL.test(href)) return;
    const open =
      event.type === "auxclick" ||
      event.ctrlKey ||
      event.metaKey ||
      anchor.dataset.linkOpen === "plain";
    if (!open) return;
    void openExternal(href).catch(() => undefined);
  };

  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);

  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("auxclick", onClick, true);
  };
}
