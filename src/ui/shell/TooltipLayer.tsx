import { onCleanup, onMount } from "solid-js";

/** 把原生 title 换成 data-tip；DOM 变化时也要跟着转，否则会被重新写回。 */
function watchTitles(): () => void {
  const convert = (el: Element) => {
    if (!el.hasAttribute("title")) return;
    const text = el.getAttribute("title");
    if (text) el.setAttribute("data-tip", text);
    el.removeAttribute("title");
  };

  const convertAll = (root: ParentNode) => {
    root.querySelectorAll?.("[title]").forEach(convert);
  };

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element) {
        convert(record.target);
        continue;
      }
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        convert(node);
        convertAll(node);
      });
    }
  });

  convertAll(document.body);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["title"],
  });

  return () => observer.disconnect();
}

/** 悬停 380ms 后在目标下方弹出气泡。 */
function watchHover(): () => void {
  const bubble = document.createElement("div");
  bubble.className = "tip";
  document.body.appendChild(bubble);

  let timer: number | undefined;
  let current: HTMLElement | null = null;

  const hide = () => {
    window.clearTimeout(timer);
    current = null;
    bubble.classList.remove("is-on");
  };

  const show = (target: HTMLElement) => {
    const text = target.dataset.tip;
    if (!text) return;
    bubble.textContent = text;
    const box = target.getBoundingClientRect();
    const half = bubble.offsetWidth / 2;
    bubble.style.left = `${Math.min(window.innerWidth - half - 8, Math.max(half + 8, box.left + box.width / 2))}px`;
    bubble.style.top = `${box.bottom + 8}px`;
    bubble.classList.add("is-on");
  };

  const over = (event: MouseEvent) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-tip]");
    if (!target || target === current) return;
    hide();
    current = target;
    timer = window.setTimeout(() => show(target), 380);
  };

  const out = (event: MouseEvent) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-tip]");
    if (target && target === current) hide();
  };

  document.addEventListener("mouseover", over);
  document.addEventListener("mouseout", out);
  window.addEventListener("scroll", hide, true);

  return () => {
    document.removeEventListener("mouseover", over);
    document.removeEventListener("mouseout", out);
    window.removeEventListener("scroll", hide, true);
    bubble.remove();
  };
}

/** 自绘 tooltip 层：接管全站 title，外观与界面一致。 */
export function TooltipLayer() {
  onMount(() => {
    const stopTitles = watchTitles();
    const stopHover = watchHover();
    onCleanup(() => {
      stopTitles();
      stopHover();
    });
  });

  return null;
}
