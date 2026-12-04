import { Show, createSignal } from "solid-js";
import type { VaultNode } from "../../ipc";
import { IconChevron } from "../../ui/icons";
import type { Row } from "./rows";

const MIME = "application/x-talc-path";

/** 行内拖动：把文件拖到目录上就是移动。
 *  dragover 阶段拿不到 dataTransfer 的内容（浏览器安全限制），只能看类型，
 *  所以内部拖动额外写一个自定义 MIME，避免把外面拖进来的文字当成文件。 */
function useDrop(node: () => VaultNode, onMove: (from: string, toDir: string) => void) {
  const [over, setOver] = createSignal(false);

  const handlers = {
    onDragStart: (event: DragEvent) => {
      const data = event.dataTransfer;
      if (!data) return;
      data.setData(MIME, node().path);
      data.setData("text/plain", node().path);
      data.effectAllowed = "move";
    },
    onDragOver: (event: DragEvent) => {
      if (node().kind !== "dir") return;
      if (!event.dataTransfer?.types.includes(MIME)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (node().kind !== "dir") return;
      const from = event.dataTransfer?.getData(MIME) ?? "";
      if (!from) return;
      event.preventDefault();
      onMove(from, node().path);
    },
  };

  return { over, handlers };
}

/** 就地重命名的输入框。提交与取消只能发生一次：回车之后紧接着会失焦，
 *  用 settled 闸门挡住第二次，否则会拿空值再改一遍名字。 */
function RenameField(props: { name: string; onDone: (name: string | null) => void }) {
  let input: HTMLInputElement | undefined;
  let settled = false;

  const finish = (value: string | null): void => {
    if (settled) return;
    settled = true;
    props.onDone(value);
  };

  const focus = (el: HTMLInputElement): void => {
    input = el;
    requestAnimationFrame(() => {
      el.focus();
      el.select();
    });
  };

  return (
    <input
      class="nrow__rename"
      ref={focus}
      value={props.name}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") finish(input?.value ?? "");
        else if (event.key === "Escape") finish(null);
      }}
      onBlur={() => finish(input?.value ?? "")}
    />
  );
}

/** 一行文件/目录。 */
export function RowView(props: {
  row: Row;
  top: number;
  open: boolean;
  active: boolean;
  focused: boolean;
  renaming: boolean;
  onPick: () => void;
  onRename: (name: string | null) => void;
  onMove: (from: string, toDir: string) => void;
}) {
  const node = () => props.row.node;
  const drag = useDrop(node, props.onMove);

  return (
    <div
      class="nrow"
      classList={{
        "is-dir": node().kind === "dir",
        "is-active": props.active,
        "is-cursor": props.focused,
        "is-renaming": props.renaming,
        "is-drop": drag.over(),
      }}
      style={{ top: `${props.top}px`, "padding-left": `${8 + props.row.depth * 14}px` }}
      role="treeitem"
      aria-level={props.row.depth + 1}
      aria-expanded={node().kind === "dir" ? props.open : undefined}
      data-path={node().path}
      data-kind={node().kind}
      draggable={!props.renaming}
      onClick={() => {
        if (!props.renaming) props.onPick();
      }}
      {...drag.handlers}
    >
      <Show when={node().kind === "dir"} fallback={<span class="nrow__chev nrow__chev--empty" />}>
        <span class="nrow__chev" classList={{ "is-open": props.open }}>
          <IconChevron size={10} />
        </span>
      </Show>

      <Show when={props.renaming} fallback={<span class="nrow__name">{node().name}</span>}>
        <RenameField name={node().name} onDone={props.onRename} />
      </Show>
    </div>
  );
}
