import { createEffect, createSignal } from "solid-js";
import { translationKeyOf } from "../../app/locale";

/** 语言组的展开状态。
 *
 *  两种语言默认展开（成对看得到）；三种及以上先折叠，只留逻辑页面标题。
 *  当前打开的文章所在的语言组自动展开；用户手动收起后保持收起，直到切到别的文章。 */
export function useLocaleGroups(current: () => string | null) {
  const [toggled, setToggled] = createSignal<Map<string, boolean>>(new Map());

  createEffect(() => {
    const path = current();
    if (!path) return;
    const key = translationKeyOf(path);
    setToggled((prev) => {
      if (prev.get(key) === true) return prev;
      const next = new Map(prev);
      next.set(key, true);
      return next;
    });
  });

  const isOpen = (key: string, total: number): boolean => {
    const manual = toggled().get(key);
    if (manual !== undefined) return manual;
    return total <= 2;
  };

  const toggle = (key: string, total: number): void => {
    const next = !isOpen(key, total);
    setToggled((prev) => new Map(prev).set(key, next));
  };

  return { isOpen, toggle };
}
