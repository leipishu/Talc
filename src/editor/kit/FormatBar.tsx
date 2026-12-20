import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import type { ExtFeature, FeatureMode } from "../../app/features";
import { settings } from "../../app/settings";
import { featureOn } from "../../ext/features";
import type { ExtKind } from "../../ext/blockSource";
import { t, type MessageKey } from "../../i18n";
import { Button } from "../../ui/kit/core/Button";
import type { Component } from "solid-js";
import { IconCanvas, IconMath, IconMermaid } from "../../ui/formatIcons";
import { IconImage, IconRedo, IconUndo } from "../../ui/icons";
import { openImageDialog } from "../../app/imageDialog";
import { runFormat } from "../format";
import type { FormatAction } from "../format";
import { activeFormatsFor } from "./activeFormats";
import { editTick } from "./tick";
import { insertExtBlock } from "../extInsert";
import { GithubMenu } from "./GithubMenu";
import { CalloutMenu } from "./CalloutMenu";
import { EDITOR_COMMANDS } from "./commands";
import type { EditorCommand } from "./commands";
import { CELL_SIZE } from "./toolbarDock";
import {
  bindGestures,
  isDragModifierHeld,
  trackDragModifier,
  trackTopInset,
} from "./toolbarGestures";
import { createToolbarDrag, type ToolbarPreview } from "./toolbarDrag";

/** 按钮上的提示：短名字 + 快捷键（有的话）。 */
function titleOf(command: EditorCommand): string {
  const label = t(command.label);
  return command.hint ? `${label} ${t(command.hint)}` : label;
}

/** 扩展块入口：和格式按钮同一套描边图标，不再混用字体字形。 */
const EXT_BUTTONS: {
  kind: ExtKind;
  feature: ExtFeature;
  label: MessageKey;
  icon: Component<{ size?: number }>;
}[] = [
  { kind: "math", feature: "math", label: "fmt.math", icon: IconMath },
  { kind: "mermaid", feature: "mermaid", label: "fmt.mermaid", icon: IconMermaid },
  { kind: "canvas", feature: "canvas", label: "fmt.canvas", icon: IconCanvas },
];

function ExtButtons(props: { view: () => EditorView | null; mode: FeatureMode }) {
  return (
    <Show when={EXT_BUTTONS.some((item) => featureOn(props.mode, item.feature))}>
      <div class="toolbar__group">
        <For each={EXT_BUTTONS}>
          {(item) => (
            <Show when={featureOn(props.mode, item.feature)}>
              <Button
                appearance="bare"
                class="toolbar__btn"
                label={t(item.label)}
                title={t(item.label)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertExtBlock(props.view(), item.kind)}
              >
                <Dynamic component={item.icon} size={16} />
              </Button>
            </Show>
          )}
        </For>
      </div>
    </Show>
  );
}

/** 插入图片：点开弹窗填链接或挑本地文件。
 *
 *  不走 `EDITOR_COMMANDS`：那批是"给选区套格式"的纯文本变换，
 *  而插图要先落盘（博客复制进静态目录、笔记复制进附件目录）再写路径，
 *  是一次带 I/O 的交互，不是一个格式命令。 */
function ImageButton(props: { view: () => EditorView | null }) {
  const open = (): void => {
    const view = props.view();
    if (!view) return;
    const { from, to } = view.state.selection.main;
    openImageDialog({ view, from, to, src: "", alt: "" });
  };

  return (
    <div class="toolbar__group">
      <Button
        appearance="bare"
        class="toolbar__btn"
        label={t("fmt.image")}
        title={t("fmt.image")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={open}
      >
        <IconImage size={16} />
      </Button>
    </div>
  );
}

/** 撤销 / 重做：钉在格式栏右端，只在直观模式出现。
 *
 *  可点状态跟着撤销栈走：`editTick` 在每次文档 / 选区变化以及整份状态被换掉
 *  （切标签、外部重载）时 +1，`undoDepth` / `redoDepth` 是纯读。 */
function HistoryButtons(props: { view: () => EditorView | null }) {
  const depth = (read: (state: EditorState) => number): number => {
    editTick();
    const view = props.view();
    return view ? read(view.state) : 0;
  };

  const run = (command: (view: EditorView) => boolean) => {
    const view = props.view();
    if (!view || !command(view)) return;
    view.focus();
  };

  const items = [
    {
      icon: IconUndo,
      label: `${t("fmt.undo")} ${t("fmt.undoHint")}`,
      run: () => run(undo),
      enabled: () => depth(undoDepth) > 0,
    },
    {
      icon: IconRedo,
      label: `${t("fmt.redo")} ${t("fmt.redoHint")}`,
      run: () => run(redo),
      enabled: () => depth(redoDepth) > 0,
    },
  ];

  return (
    <div class="toolbar__group toolbar__history">
      <For each={items}>
        {(item) => (
          <Button
            appearance="bare"
            class="toolbar__btn"
            label={item.label}
            title={item.label}
            disabled={!item.enabled()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={item.run}
          >
            <Dynamic component={item.icon} size={16} />
          </Button>
        )}
      </For>
    </div>
  );
}

/** 吸附落位：真工具栏从「只有第一个按钮的一格」快速展开（与幽灵收格同一节奏） */
function expandFromCell(node: HTMLElement, vertical: boolean): void {
  const collapsed = vertical
    ? `inset(0 0 calc(100% - ${CELL_SIZE}px) 0)`
    : `inset(0 calc(100% - ${CELL_SIZE}px) 0 0)`;
  node.animate([{ clipPath: collapsed }, { clipPath: "inset(0)" }], {
    duration: 200,
    easing: "cubic-bezier(0.32, 0.72, 0, 1)",
  });
}

/** 拖动时的落点预览：浮在容器上，跟着目标停靠位滑过去 */
function DropPreview(props: { spot: () => ToolbarPreview | null }) {
  return (
    <Show when={props.spot()}>
      {(spot) => (
        <div
          class="toolbar-drop"
          data-dock={spot().dock}
          style={{
            transform: `translate3d(${spot().x}px, ${spot().y}px, 0)`,
            width: `${spot().width}px`,
            height: `${spot().height}px`,
          }}
        />
      )}
    </Show>
  );
}

/** 格式按钮区：分组按钮 + 扩展块 + GitHub + 图片。
 *  按钮全部来自 `kit/commands` 那张表，和斜杠菜单同源；
 *  显示哪些语法由设置里的逐项开关决定，选区已带某个格式时按钮亮起，再点一次是剥离。 */
function CommandButtons(props: { view: () => EditorView | null; mode: FeatureMode }) {
  const groups = createMemo(() =>
    EDITOR_COMMANDS.map((group) =>
      group.filter((command) => settings().editor.formatItems[command.id]),
    ).filter((group) => group.length > 0),
  );
  const active = createMemo(() => {
    editTick();
    const view = props.view();
    return view ? activeFormatsFor(view) : new Set<FormatAction>();
  });
  /** FormatBar 在笔记里只挂直观模式；博客/简单模式若开了开关也能用这些语法。 */
  const showGithub = createMemo(() => featureOn(props.mode, "github"));

  return (
    <div class="toolbar__main">
      <For each={groups()}>
        {(group) => (
          <div class="toolbar__group">
            <For each={group}>
              {(command) => (
                <Button
                  appearance="bare"
                  class="toolbar__btn"
                  label={titleOf(command)}
                  title={titleOf(command)}
                  on={active().has(command.id)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runFormat(props.view(), command.id)}
                >
                  <Show
                    when={command.icon}
                    fallback={<span class="toolbar__label">{command.text}</span>}
                  >
                    {(icon) => <Dynamic component={icon()} size={16} />}
                  </Show>
                </Button>
              )}
            </For>
          </div>
        )}
      </For>
      <ExtButtons view={props.view} mode={props.mode} />
      <Show when={featureOn(props.mode, "callout")}>
        <CalloutMenu view={props.view} variant="github" />
      </Show>
      <Show when={featureOn(props.mode, "container")}>
        <CalloutMenu view={props.view} variant="container" />
      </Show>
      <Show when={showGithub()}>
        <GithubMenu view={props.view} />
      </Show>
      <ImageButton view={props.view} />
    </div>
  );
}

/** 只管编辑器的格式栏。博客挂在直观模式，笔记也挂同一份。
 *
 *  `view` 用访问器传进来：博客按窗格取，笔记按叶子取，谁都不用知道对方的 store。
 *  `mode` 决定公式 / 图表 / 白板的入口是否出现。
 *
 *  悬浮卡片：滚轮停在上面调大小，按住拖到左 / 右 / 底部吸附，位置与缩放都写进设置。 */
export function FormatBar(props: { view: () => EditorView | null; mode: FeatureMode }) {
  let root: HTMLDivElement | undefined;
  const drag = createToolbarDrag(() => root);
  const [insetTop, setInsetTop] = createSignal(0);
  const dock = () => settings().editor.toolbarDock;

  onMount(() => {
    const node = root;
    if (!node) return;
    onCleanup(bindGestures(node));
    onCleanup(trackTopInset(node, setInsetTop));
    onCleanup(trackDragModifier());
  });

  /** 按住 Alt / ⌘ 时，工具栏任意位置按下都交给拖拽；否则按钮照常点击。
   *  读事件自带的修饰键而非信号：焦点在编辑区、侧栏或空白处时，全局 keydown
   *  可能因窗口 blur（Windows 按 Alt 激活菜单栏）被清掉，事件本身才最可靠。 */
  const onPointerDown = (event: PointerEvent): void => {
    if (event.altKey || event.metaKey || isDragModifierHeld()) drag.onPointerDown(event);
  };

  createEffect(
    on(
      drag.expandTick,
      () => {
        if (root) expandFromCell(root, dock() === "left" || dock() === "right");
      },
      { defer: true },
    ),
  );

  return (
    <>
      <div
        class="toolbar"
        classList={{
          "is-dock-left": dock() === "left",
          "is-dock-right": dock() === "right",
          "is-dock-bottom": dock() === "bottom",
          "is-drag-source": drag.dragging(),
          "is-landing": drag.landing(),
          "is-draggable": isDragModifierHeld(),
        }}
        data-dock={dock()}
        style={{
          "--tb-scale": String(settings().editor.toolbarScale),
          "--tb-top": `${insetTop()}px`,
        }}
        role="toolbar"
        aria-label={t("fmt.toolbar")}
        ref={root}
        onPointerDown={onPointerDown}
      >
        <CommandButtons view={props.view} mode={props.mode} />
        <HistoryButtons view={props.view} />
      </div>
      <DropPreview spot={drag.preview} />
    </>
  );
}
