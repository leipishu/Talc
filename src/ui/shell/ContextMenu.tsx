import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { trashFile } from "../../app/document";
import { setRenaming } from "../../app/fileOps";
import { activeView } from "../../app/modes/store";
import { openExternal } from "../../ipc";
import { runFormat } from "../../editor/format";
import { t } from "../../i18n";
import { useDismiss } from "../dismiss";
import { closeCustomMenu, customMenu, type CustomMenu } from "./menu";

type Field = HTMLInputElement | HTMLTextAreaElement;

type MenuState =
  | { kind: "file"; x: number; y: number; path: string }
  | { kind: "editor"; x: number; y: number }
  | { kind: "field"; x: number; y: number; field: Field }
  | { kind: "link"; x: number; y: number; href: string };

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败，不打断写作
  }
}

/** 把文本塞回输入框，并补发事件——setRangeText 不会自己触发 input/change。 */
function writeField(field: Field, text: string): void {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  field.setRangeText(text, start, end, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function Item(props: { label: string; danger?: boolean; run: () => void }) {
  return (
    <button class="ctx__item" classList={{ "is-danger": props.danger }} onClick={() => props.run()}>
      {props.label}
    </button>
  );
}

function FileMenu(props: { path: string; onDone: () => void }) {
  const name = () => props.path.split(/[\\/]/).pop() ?? props.path;
  const items = [
    { label: t("ctx.rename"), run: () => setRenaming(props.path) },
    { label: t("ctx.copyPath"), run: () => void copyText(props.path) },
    { label: t("ctx.copyName"), run: () => void copyText(name()) },
    {
      label: t("ctx.copyLink"),
      run: () => void copyText(`[${name().replace(/\.mdx?$/, "")}](${props.path})`),
    },
    { label: t("ctx.trash"), danger: true, run: () => void trashFile(props.path) },
  ];

  return (
    <>
      <div class="ctx__title">{name()}</div>
      <For each={items}>
        {(item) => (
          <Item
            label={item.label}
            danger={"danger" in item && item.danger}
            run={() => {
              item.run();
              props.onDone();
            }}
          />
        )}
      </For>
    </>
  );
}

function EditorMenu(props: { onDone: () => void }) {
  const selected = () => {
    const view = activeView();
    const range = view?.state.selection.main;
    return view && range ? view.state.sliceDoc(range.from, range.to) : "";
  };

  const items = [
    {
      label: t("ctx.cut"),
      run: () => {
        const view = activeView();
        void copyText(selected());
        view?.dispatch(view.state.replaceSelection(""));
      },
    },
    { label: t("ctx.copy"), run: () => void copyText(selected()) },
    {
      label: t("ctx.paste"),
      run: () => {
        void navigator.clipboard.readText().then((text) => {
          const view = activeView();
          if (text && view) view.dispatch(view.state.replaceSelection(text));
        });
      },
    },
    {
      label: t("ctx.selectAll"),
      run: () => {
        const view = activeView();
        view?.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      },
    },
    { label: t("fmt.bold"), run: () => runFormat(activeView(), "bold") },
    { label: t("fmt.code"), run: () => runFormat(activeView(), "code") },
  ];

  return (
    <For each={items}>
      {(item) => (
        <Item
          label={item.label}
          run={() => {
            item.run();
            props.onDone();
          }}
        />
      )}
    </For>
  );
}

function FieldMenu(props: { field: Field; onDone: () => void }) {
  const selected = () => {
    const { selectionStart, selectionEnd, value } = props.field;
    return value.slice(selectionStart ?? 0, selectionEnd ?? 0);
  };

  const items = [
    {
      label: t("ctx.cut"),
      run: () => {
        void copyText(selected());
        writeField(props.field, "");
      },
    },
    { label: t("ctx.copy"), run: () => void copyText(selected()) },
    {
      label: t("ctx.paste"),
      run: () => {
        void navigator.clipboard.readText().then((text) => {
          if (text) writeField(props.field, text);
        });
      },
    },
    { label: t("ctx.selectAll"), run: () => props.field.select() },
  ];

  return (
    <For each={items}>
      {(item) => (
        <Item
          label={item.label}
          run={() => {
            item.run();
            props.onDone();
          }}
        />
      )}
    </For>
  );
}

function LinkMenu(props: { href: string; onDone: () => void }) {
  return (
    <>
      <div class="ctx__title">{props.href}</div>
      <Item
        label={t("ctx.openLink")}
        run={() => {
          void openExternal(props.href);
          props.onDone();
        }}
      />
      <Item
        label={t("ctx.copyPath")}
        run={() => {
          void copyText(props.href);
          props.onDone();
        }}
      />
    </>
  );
}

/** 按命中的元素决定弹哪一份菜单。 */
function pickMenu(target: HTMLElement, point: { x: number; y: number }): MenuState | null {
  const file = target.closest<HTMLElement>('[data-menu="file"]');
  if (file?.dataset.path) return { kind: "file", ...point, path: file.dataset.path };

  const anchor = target.closest<HTMLAnchorElement>("a[href]");
  if (anchor) return { kind: "link", ...point, href: anchor.href };

  const field = target.closest<Field>("input, textarea");
  if (field) return { kind: "field", ...point, field };

  if (target.closest(".cm-editor")) return { kind: "editor", ...point };
  return null;
}

function edgeFor(x: number, y: number): string {
  const flipX = x > window.innerWidth - 210 ? "-100%" : "0";
  const flipY = y > window.innerHeight - 200 ? "-100%" : "0";
  return `translate(${flipX}, ${flipY})`;
}

/** 局部菜单：内容由调用方给，外壳与应用自己的右键菜单完全一致。 */
function CustomMenuView(props: { menu: CustomMenu; attach: (el: HTMLDivElement) => void }) {
  return (
    <div
      ref={props.attach}
      class="ctx"
      style={{
        left: `${props.menu.x}px`,
        top: `${props.menu.y}px`,
        transform: edgeFor(props.menu.x, props.menu.y),
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <Show when={props.menu.title}>{(title) => <div class="ctx__title">{title()}</div>}</Show>
      <For each={props.menu.items}>
        {(item) => (
          <Item
            label={item.label}
            danger={item.danger}
            run={() => {
              item.run();
              closeCustomMenu();
            }}
          />
        )}
      </For>
    </div>
  );
}

/** 全局右键菜单。
 *
 *  每个 contextmenu 事件都 preventDefault：只在认识的区域拦截，其余地方就会
 *  漏出 WebView 的系统菜单，两套菜单混在一起非常突兀。输入框、链接、编辑器、
 *  文件项各自给自己的那一份。 */
export function ContextMenu() {
  const [menu, setMenu] = createSignal<MenuState | null>(null);
  let builtin: HTMLDivElement | undefined;
  let custom: HTMLDivElement | undefined;

  const close = (): void => {
    setMenu(null);
    closeCustomMenu();
  };

  // 两份菜单都靠"点别处"收起：捕获阶段的 pointerdown，绕过各处的
  // stopPropagation；点菜单自己不算。
  useDismiss(close, {
    active: () => menu() !== null || customMenu() !== null,
    keep: () => [builtin, custom],
  });

  onMount(() => {
    const open = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      event.preventDefault();
      closeCustomMenu();
      setMenu(pickMenu(target, { x: event.clientX, y: event.clientY }));
    };

    window.addEventListener("contextmenu", open);
    onCleanup(() => window.removeEventListener("contextmenu", open));
  });

  const edge = () => {
    const state = menu();
    return state ? edgeFor(state.x, state.y) : "";
  };

  return (
    <>
      <Show when={customMenu()}>
        {(menuState) => <CustomMenuView menu={menuState()} attach={(el) => (custom = el)} />}
      </Show>
      <Show when={menu()}>
        {(state) => (
          <div
            ref={(el) => (builtin = el)}
            class="ctx"
            style={{ left: `${state().x}px`, top: `${state().y}px`, transform: edge() }}
            onClick={(event) => event.stopPropagation()}
          >
            <Show when={state().kind === "file"}>
              <FileMenu path={(state() as { path: string }).path} onDone={() => setMenu(null)} />
            </Show>
            <Show when={state().kind === "editor"}>
              <EditorMenu onDone={() => setMenu(null)} />
            </Show>
            <Show when={state().kind === "field"}>
              <FieldMenu field={(state() as { field: Field }).field} onDone={() => setMenu(null)} />
            </Show>
            <Show when={state().kind === "link"}>
              <LinkMenu href={(state() as { href: string }).href} onDone={() => setMenu(null)} />
            </Show>
          </div>
        )}
      </Show>
    </>
  );
}
