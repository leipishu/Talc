import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { trashFile } from "../../app/document";
import { setRenaming } from "../../app/fileOps";
import { activeView } from "../../app/modes/store";
import { runFormat } from "../../editor/format";
import { t } from "../../i18n";

type MenuState =
  { kind: "file"; x: number; y: number; path: string } | { kind: "editor"; x: number; y: number };

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败，不打断写作
  }
}

function FileMenu(props: { path: string; onDone: () => void }) {
  const name = () => props.path.split(/[\\/]/).pop() ?? props.path;
  const items = [
    {
      label: t("ctx.rename"),
      run: () => setRenaming(props.path),
    },
    {
      label: t("ctx.copyPath"),
      run: () => void copyText(props.path),
    },
    {
      label: t("ctx.copyName"),
      run: () => void copyText(name()),
    },
    {
      label: t("ctx.copyLink"),
      run: () => void copyText(`[${name().replace(/\.mdx?$/, "")}](${props.path})`),
    },
    {
      label: t("ctx.trash"),
      danger: true,
      run: () => void trashFile(props.path),
    },
  ];

  return (
    <>
      <div class="ctx__title">{name()}</div>
      <For each={items}>
        {(item) => (
          <button
            class="ctx__item"
            classList={{ "is-danger": "danger" in item && item.danger }}
            onClick={() => {
              item.run();
              props.onDone();
            }}
          >
            {item.label}
          </button>
        )}
      </For>
    </>
  );
}

function EditorMenu(props: { onDone: () => void }) {
  const view = activeView();

  const selected = () => {
    const range = view?.state.selection.main;
    return view && range ? view.state.sliceDoc(range.from, range.to) : "";
  };

  const items = [
    {
      label: "剪切",
      run: () => {
        void copyText(selected());
        view?.dispatch(view.state.replaceSelection(""));
      },
    },
    { label: "复制", run: () => void copyText(selected()) },
    {
      label: "粘贴",
      run: () => {
        void navigator.clipboard.readText().then((text) => {
          if (text && view) view.dispatch(view.state.replaceSelection(text));
        });
      },
    },
    {
      label: "全选",
      run: () => view?.dispatch({ selection: { anchor: 0, head: view.state.doc.length } }),
    },
    { label: "加粗", run: () => runFormat(view, "bold") },
    { label: "行内代码", run: () => runFormat(view, "code") },
  ];

  return (
    <For each={items}>
      {(item) => (
        <button
          class="ctx__item"
          onClick={() => {
            item.run();
            props.onDone();
          }}
        >
          {item.label}
        </button>
      )}
    </For>
  );
}

/** 全局右键菜单：文件项给路径动作，编辑器给剪贴板与格式动作。 */
export function ContextMenu() {
  const [menu, setMenu] = createSignal<MenuState | null>(null);

  onMount(() => {
    const open = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-menu="file"], .cm-editor',
      );
      if (!target) return;

      const path = target.dataset.path;
      if (target.dataset.menu === "file" && path) {
        event.preventDefault();
        setMenu({ kind: "file", x: event.clientX, y: event.clientY, path });
        return;
      }
      if (target.classList.contains("cm-editor")) {
        event.preventDefault();
        setMenu({ kind: "editor", x: event.clientX, y: event.clientY });
      }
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

  return (
    <Show when={menu()}>
      {(state) => (
        <div
          class="ctx"
          style={{ left: `${state().x}px`, top: `${state().y}px` }}
          onClick={(event) => event.stopPropagation()}
        >
          <Show
            when={state().kind === "file"}
            fallback={<EditorMenu onDone={() => setMenu(null)} />}
          >
            <FileMenu path={(state() as { path: string }).path} onDone={() => setMenu(null)} />
          </Show>
        </div>
      )}
    </Show>
  );
}
