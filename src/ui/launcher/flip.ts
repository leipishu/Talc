/** 布局变化时给卡片补一段位移：先记旧位置，更新后从旧位置滑到新位置。 */
export function animateLayout(update: () => void): void {
  const before = new Map<string, DOMRect>();
  for (const el of document.querySelectorAll<HTMLElement>("[data-card-id]")) {
    if (el.dataset.cardId) before.set(el.dataset.cardId, el.getBoundingClientRect());
  }
  update();
  requestAnimationFrame(() => {
    for (const el of document.querySelectorAll<HTMLElement>("[data-card-id]")) {
      const old = before.get(el.dataset.cardId ?? "");
      if (!old) continue;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (dx === 0 && dy === 0) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
        duration: 190,
        easing: "cubic-bezier(.2, .7, .3, 1)",
      });
    }
  });
}
