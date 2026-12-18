import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { JSX } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { t, type MessageKey } from "../../i18n";
import { Button } from "../../ui/kit/core/Button";
import { menuPosition, type MenuBox } from "./githubMenuPlacement";

/** 直观模式工具栏里的 GitHub 链接下拉。
 *  展示的是用户要什么，不是底层写法；选中后插入对应模板并选中占位部分。 */

interface Template {
  label: MessageKey;
  hint: MessageKey;
  kind: "user" | "issue" | "pr";
  text: string;
  /** 光标相对插入起点的偏移；落在占位内容上，替换即可用 */
  select: number;
}

const TEMPLATES: Template[] = [
  {
    label: "fmt.github.user",
    hint: "fmt.github.user.hint",
    kind: "user",
    text: "@[gh-user]xxx",
    select: 11,
  },
  {
    label: "fmt.github.issue",
    hint: "fmt.github.issue.hint",
    kind: "issue",
    text: '#[gh-issue ; proj="https://github.com/owner/repo"]123',
    select: 49,
  },
  {
    label: "fmt.github.pr",
    hint: "fmt.github.pr.hint",
    kind: "pr",
    text: '#[gh-pr ; proj="https://github.com/owner/repo"]123',
    select: 46,
  },
];

/** 三种链接各用一个小图标区分，不靠语法符号当装饰。 */
function markShape(kind: Template["kind"]): JSX.Element {
  if (kind === "user") {
    return (
      <>
        <circle cx="8" cy="5.6" r="2.4" />
        <path d="M3.4 13.2c.6-2.4 2.4-3.6 4.6-3.6s4 1.2 4.6 3.6" />
      </>
    );
  }
  if (kind === "issue") {
    return (
      <>
        <circle cx="8" cy="8" r="5.4" />
        <path d="M8 5v3.6M8 11h.01" />
      </>
    );
  }
  return (
    <>
      <circle cx="4" cy="3.6" r="1.6" />
      <circle cx="4" cy="12.4" r="1.6" />
      <circle cx="12" cy="12.4" r="1.6" />
      <path d="M4 5.2v5.6M12 10.8V7.4c0-1-.8-1.8-1.8-1.8H7.8" />
    </>
  );
}

function Mark(props: { kind: Template["kind"] }) {
  return (
    <span
      style={{
        display: "grid",
        "place-items": "center",
        flex: "none",
        width: "30px",
        height: "30px",
        "border-radius": "var(--r-sm)",
        color: "var(--accent)",
        background: "var(--accent-soft)",
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        {markShape(props.kind)}
      </svg>
    </span>
  );
}

function MenuRow(props: { template: Template; onPick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      class="ui-hit ctx__item"
      style={{
        display: "flex",
        gap: "10px",
        "align-items": "center",
        padding: "8px 9px",
        "border-radius": "var(--r-sm)",
      }}
      onClick={props.onPick}
    >
      <Mark kind={props.template.kind} />
      <span style={{ display: "grid", gap: "2px", "min-width": "0" }}>
        <span style={{ color: "var(--text-1)", "font-size": "var(--fs-ui)", "font-weight": "600" }}>
          {t(props.template.label)}
        </span>
        <span
          style={{
            color: "var(--text-2)",
            "font-size": "var(--fs-meta)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {t(props.template.hint)}
        </span>
      </span>
    </button>
  );
}

function MenuList(props: {
  onPick: (template: Template) => void;
  box: MenuBox;
  attach: (el: HTMLDivElement) => void;
}) {
  return (
    <div
      ref={props.attach}
      class="ctx"
      role="menu"
      style={{
        position: "fixed",
        left: `${props.box.left}px`,
        top: `${props.box.top}px`,
        width: "268px",
        padding: "6px",
        "max-height": "calc(100vh - 16px)",
        overflow: "auto",
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div class="ctx__title" style={{ "margin-bottom": "6px" }}>
        {t("fmt.github")}
      </div>
      <For each={TEMPLATES}>
        {(template) => <MenuRow template={template} onPick={() => props.onPick(template)} />}
      </For>
    </div>
  );
}

/** 按触发按钮和卡片实测尺寸落点；开合、缩放、滚动都重算一次。 */
function usePlacement(
  open: () => boolean,
  refs: () => { root?: HTMLDivElement; menu?: HTMLDivElement },
) {
  const [box, setBox] = createSignal<MenuBox>({ left: 0, top: 0 });

  const place = (): void => {
    const trigger = refs().root?.firstElementChild;
    const menu = refs().menu;
    if (!trigger || !menu) return;
    setBox(
      menuPosition(
        trigger.getBoundingClientRect(),
        { width: menu.offsetWidth, height: menu.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  };

  onMount(() => {
    const reflow = (): void => {
      if (open()) place();
    };
    window.addEventListener("resize", reflow);
    window.addEventListener("scroll", reflow, true);
    onCleanup(() => {
      window.removeEventListener("resize", reflow);
      window.removeEventListener("scroll", reflow, true);
    });
  });

  createEffect(() => {
    if (!open()) return;
    // 同步摆一次，避免菜单先闪在左上角；下一帧再按最终排版微调
    place();
    requestAnimationFrame(place);
  });

  return { box, place };
}

/** 点外面或按 Esc 收起；收起后焦点回到触发按钮。 */
function useDismiss(
  open: () => boolean,
  close: () => void,
  root: () => HTMLDivElement | undefined,
  focus: () => void,
) {
  onMount(() => {
    const outside = (event: MouseEvent): void => {
      if (open() && root() && !root()?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent): void => {
      if (open() && event.key === "Escape") {
        close();
        focus();
      }
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    onCleanup(() => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    });
  });
}

function insert(view: EditorView | null, template: Template): void {
  if (!view) return;
  const { from, to } = view.state.selection.main;
  const at = from + template.select;
  view.dispatch({
    changes: { from, to, insert: template.text },
    selection: { anchor: at, head: at + 3 },
  });
  view.focus();
}

export function GithubMenu(props: { view: () => EditorView | null }) {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;
  let menu: HTMLDivElement | undefined;
  const { box } = usePlacement(open, () => ({ root, menu }));
  const close = (): void => {
    setOpen(false);
  };
  useDismiss(
    open,
    close,
    () => root,
    () => root?.querySelector("button")?.focus(),
  );

  const pick = (template: Template): void => {
    close();
    insert(props.view(), template);
  };

  return (
    <div class="toolbar__group" ref={root}>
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
        <MenuList
          box={box()}
          onPick={pick}
          attach={(el) => {
            menu = el;
          }}
        />
      </Show>
    </div>
  );
}
