import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { JSX } from "solid-js";
import { Portal } from "solid-js/web";
import type { EditorView } from "@codemirror/view";
import { CALLOUT_ICON_PATHS, CALLOUT_KINDS, type CalloutKind } from "../../doc/callouts";
import { CONTAINER_COLOR, CONTAINER_KINDS, type ContainerKind } from "../../doc/containers";
import { t } from "../../i18n";
import { calloutLabels, containerLabels } from "../../i18n/callouts";
import { Button } from "../../ui/kit/core/Button";
import { IconChevronDown } from "../../ui/icons";
import { IconCallout, IconContainer } from "../../ui/formatIcons";
import { insertCallout, insertContainer } from "../calloutEdit";
import { menuPosition, type MenuBox } from "./githubMenuPlacement";

type MenuVariant = "github" | "container";

function CalloutGlyph(props: { kind: CalloutKind }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path fill-rule="evenodd" d={CALLOUT_ICON_PATHS[props.kind]} />
    </svg>
  );
}

function RowShell(props: { onClick: () => void; children: JSX.Element }) {
  return (
    <button
      type="button"
      role="menuitem"
      class="ui-hit ctx__item"
      style={{
        display: "flex",
        gap: "10px",
        "align-items": "center",
        padding: "7px 9px",
        "border-radius": "var(--r-sm)",
      }}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function MenuRow(props: { kind: CalloutKind; onPick: () => void }) {
  return (
    <RowShell onClick={props.onPick}>
      <span
        class={`cm-callout--${props.kind}`}
        style={{
          display: "grid",
          "place-items": "center",
          flex: "none",
          width: "28px",
          height: "28px",
          "border-radius": "var(--r-sm)",
          color: "var(--callout)",
          background: "color-mix(in srgb, var(--callout) 14%, transparent)",
        }}
      >
        <CalloutGlyph kind={props.kind} />
      </span>
      <span style={{ color: "var(--text-1)", "font-size": "var(--fs-ui)", "font-weight": "600" }}>
        {calloutLabels()[props.kind]}
      </span>
    </RowShell>
  );
}

function ContainerRow(props: { kind: ContainerKind; onPick: () => void }) {
  return (
    <RowShell onClick={props.onPick}>
      <span
        class={`cm-callout--${CONTAINER_COLOR[props.kind]}`}
        style={{
          display: "grid",
          "place-items": "center",
          flex: "none",
          width: "28px",
          height: "28px",
          "border-radius": "var(--r-sm)",
          color: "var(--callout)",
          background: "color-mix(in srgb, var(--callout) 12%, transparent)",
          border: "1px solid color-mix(in srgb, var(--callout) 45%, transparent)",
          "font-family": "var(--font-mono)",
          "font-size": "10px",
          "font-weight": "700",
        }}
      >
        :::
      </span>
      <span style={{ color: "var(--text-1)", "font-size": "var(--fs-ui)", "font-weight": "600" }}>
        {containerLabels()[props.kind]}
      </span>
    </RowShell>
  );
}

function MenuList(props: {
  box: MenuBox;
  variant: MenuVariant;
  onPickCallout: (kind: CalloutKind) => void;
  onPickContainer: (kind: ContainerKind) => void;
  attach: (el: HTMLDivElement) => void;
}) {
  return (
    <Portal>
      <div
        ref={props.attach}
        class="ctx"
        role="menu"
        style={{
          position: "fixed",
          left: `${props.box.left}px`,
          top: `${props.box.top}px`,
          width: "208px",
          padding: "6px",
          "max-height": "calc(100vh - 16px)",
          overflow: "auto",
        }}
        onMouseDown={(event) => event.preventDefault()}
      >
        <div class="ctx__title" style={{ "margin-bottom": "6px" }}>
          {t(props.variant === "github" ? "fmt.calloutGithub" : "fmt.container")}
        </div>
        {props.variant === "github" ? (
          <For each={CALLOUT_KINDS}>
            {(kind) => <MenuRow kind={kind} onPick={() => props.onPickCallout(kind)} />}
          </For>
        ) : (
          <For each={CONTAINER_KINDS}>
            {(kind) => <ContainerRow kind={kind} onPick={() => props.onPickContainer(kind)} />}
          </For>
        )}
      </div>
    </Portal>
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
    place();
    requestAnimationFrame(place);
  });

  return { box };
}

function useDismiss(
  open: () => boolean,
  close: () => void,
  refs: () => { root?: HTMLDivElement; menu?: HTMLDivElement },
  focus: () => void,
): void {
  onMount(() => {
    const outside = (event: MouseEvent): void => {
      if (!open()) return;
      const target = event.target as Node | null;
      const { root, menu } = refs();
      if (!target || root?.contains(target) || menu?.contains(target)) return;
      close();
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

/** 格式栏下拉：GitHub 提示块与 VitePress 容器各占一个入口。 */
export function CalloutMenu(props: { view: () => EditorView | null; variant: MenuVariant }) {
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
    () => ({ root, menu }),
    () => root?.querySelector("button")?.focus(),
  );

  const github = () => props.variant === "github";
  const label = () => t(github() ? "fmt.callout" : "fmt.container");
  const pickCallout = (kind: CalloutKind): void => {
    close();
    insertCallout(props.view(), kind);
  };
  const pickContainer = (kind: ContainerKind): void => {
    close();
    insertContainer(props.view(), kind);
  };

  return (
    <div class="toolbar__group" ref={root}>
      <Button
        appearance="bare"
        class="toolbar__btn toolbar__btn--github"
        label={label()}
        title={label()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
      >
        {github() ? <IconCallout size={16} /> : <IconContainer size={16} />}
        <span class="toolbar__github-caret">
          <IconChevronDown size={12} />
        </span>
      </Button>
      <Show when={open()}>
        <MenuList
          box={box()}
          variant={props.variant}
          onPickCallout={pickCallout}
          onPickContainer={pickContainer}
          attach={(el) => {
            menu = el;
          }}
        />
      </Show>
    </div>
  );
}
