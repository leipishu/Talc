import { For, Show, createSignal, onCleanup, onMount } from "solid-js";

interface MenuState {
  x: number;
  y: number;
  path: string;
}

/** 监听右键：只接管带 data-menu="file" 的元素，其余保持系统菜单。 */
function useContextTargets(setMenu: (state: MenuState | null) => void): void {
  onMount(() => {
    const open = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-menu="file"]',
      );
      if (!target) return;
      const path = target.dataset.path ?? "";
      if (!path) return;
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY, path });
    };
    const close = () => setMenu(null);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    window.addEventListener("contextmenu", open);
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", escape);
    onCleanup(() => {
      window.removeEventListener("contextmenu", open);
      window.removeEventListener("click", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", escape);
    });
  });
}

/** 全局右键菜单：只服务"文件路径"这一类目标，动作都基于路径本身。 */
export function ContextMenu() {
  const [menu, setMenu] = createSignal<MenuState | null>(null);
  useContextTargets(setMenu);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // 剪贴板不可用时静默失败，不打断写作
    }
    setMenu(null);
  };

  const name = (path: string) => path.split(/[\\/]/).pop() ?? path;

  return (
    <Show when={menu()}>
      {(state) => (
        <div
          class="ctx"
          style={{ left: `${state().x}px`, top: `${state().y}px` }}
          onClick={(event) => event.stopPropagation()}
        >
          <div class="ctx__title">{name(state().path)}</div>
          <For
            each={[
              { label: "复制路径", run: () => copy(state().path) },
              {
                label: "复制文件名",
                run: () => copy(name(state().path)),
              },
              {
                label: "复制 Markdown 链接",
                run: () => copy(`[${name(state().path).replace(/\.mdx?$/, "")}](${state().path})`),
              },
            ]}
          >
            {(item) => (
              <button class="ctx__item" onClick={() => void item.run()}>
                {item.label}
              </button>
            )}
          </For>
        </div>
      )}
    </Show>
  );
}
