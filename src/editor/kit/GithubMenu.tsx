import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { t, type MessageKey } from "../../i18n";
import { Button } from "../../ui/kit/core/Button";

/** 直观模式工具栏里的 GitHub 语法下拉：三种写法一眼可见，点一下插到光标处。
 *  后端导出与预览都认识这些标记，所以这里只做纯文本插入。 */

interface Template {
  label: MessageKey;
  text: string;
  /** 光标相对插入起点的偏移；落在 xxx 上，替换即可用 */
  select: number;
}

const TEMPLATES: Template[] = [
  { label: "fmt.github.user", text: "@[gh-user]xxx", select: 11 },
  {
    label: "fmt.github.issue",
    text: '#[gh-issue ; proj="https://github.com/owner/repo"]123',
    select: 49,
  },
  {
    label: "fmt.github.pr",
    text: '#[gh-pr ; proj="https://github.com/owner/repo"]123',
    select: 46,
  },
];

function MenuList(props: { onPick: (template: Template) => void }) {
  return (
    <div
      class="ctx"
      role="menu"
      style={{ position: "absolute", top: "calc(100% + 4px)", left: "0", "min-width": "320px" }}
    >
      <For each={TEMPLATES}>
        {(template) => (
          <button
            type="button"
            role="menuitem"
            class="ctx__item"
            onClick={() => props.onPick(template)}
          >
            <span>{t(template.label)}</span>
            <code
              style={{
                display: "block",
                "font-family": "var(--font-mono)",
                "font-size": "var(--fs-meta)",
                color: "var(--accent)",
              }}
            >
              {template.text}
            </code>
          </button>
        )}
      </For>
    </div>
  );
}

export function GithubMenu(props: { view: () => EditorView | null }) {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;

  onMount(() => {
    const outside = (event: MouseEvent): void => {
      if (open() && root && !root.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    onCleanup(() => document.removeEventListener("mousedown", outside));
  });

  const insert = (template: Template): void => {
    const view = props.view();
    setOpen(false);
    if (!view) return;
    const { from, to } = view.state.selection.main;
    const at = from + template.select;
    view.dispatch({
      changes: { from, to, insert: template.text },
      selection: { anchor: at, head: at + 3 },
    });
    view.focus();
  };

  return (
    <div class="toolbar__group" style={{ position: "relative" }} ref={root}>
      <Button
        appearance="bare"
        class="toolbar__btn"
        label={t("fmt.github")}
        title={t("fmt.github")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
      >
        <span class="toolbar__label">GH ▾</span>
      </Button>
      <Show when={open()}>
        <MenuList onPick={insert} />
      </Show>
    </div>
  );
}
