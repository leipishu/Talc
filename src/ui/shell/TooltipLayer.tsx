import { onCleanup, onMount } from "solid-js";

/** 自定义 tooltip：把原生的 title 换成自绘气泡，外观与界面一致。 */
export function TooltipLayer() {
  onMount(() => {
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
      // 首次悬停时把 title 搬到 data-tip，避免原生气泡同时出现
      if (target.hasAttribute("title")) {
        target.dataset.tip = target.getAttribute("title") ?? "";
        target.removeAttribute("title");
      }
      const text = target.dataset.tip;
      if (!text) return;

      bubble.textContent = text;
      const box = target.getBoundingClientRect();
      const half = bubble.offsetWidth / 2;
      const left = Math.min(
        window.innerWidth - half - 8,
        Math.max(half + 8, box.left + box.width / 2),
      );
      bubble.style.left = `${left}px`;
      bubble.style.top = `${box.bottom + 8}px`;
      bubble.classList.add("is-on");
    };

    const over = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-tip], [title]",
      );
      if (!target || target === current) return;
      hide();
      current = target;
      timer = window.setTimeout(() => show(target), 380);
    };

    const out = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-tip], [title]",
      );
      if (target && target === current) hide();
    };

    document.addEventListener("mouseover", over);
    document.addEventListener("mouseout", out);
    window.addEventListener("scroll", hide, true);
    onCleanup(() => {
      document.removeEventListener("mouseover", over);
      document.removeEventListener("mouseout", out);
      window.removeEventListener("scroll", hide, true);
      bubble.remove();
    });
  });

  return null;
}
