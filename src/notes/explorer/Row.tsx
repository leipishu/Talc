import { Show } from "solid-js";
import { IconChevron } from "../../ui/icons";
import type { Row } from "./rows";
import { clickSuppressed } from "../tabs/drag";
import { dropDir, startRowDrag } from "./rowDrag";
import { isImeKey } from "../../app/ime";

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
        if (isImeKey(event)) return;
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
  selected: boolean;
  focused: boolean;
  renaming: boolean;
  dragPaths: string[];
  onPick: (event: MouseEvent) => void;
  onRename: (name: string | null) => void;
  onMove: (paths: string[], toDir: string) => void;
}) {
  const node = () => props.row.node;

  return (
    <div
      class="ui-row nrow"
      classList={{
        "is-dir": node().kind === "dir",
        "is-on": props.active,
        "is-selected": props.selected,
        "is-cursor": props.focused,
        "is-renaming": props.renaming,
        "is-drop": dropDir() === node().path,
      }}
      style={{ top: `${props.top}px`, "padding-left": `${8 + props.row.depth * 14}px` }}
      role="treeitem"
      aria-level={props.row.depth + 1}
      aria-selected={props.selected}
      aria-expanded={node().kind === "dir" ? props.open : undefined}
      data-path={node().path}
      data-kind={node().kind}
      onPointerDown={(event) => {
        if (props.renaming) return;
        startRowDrag(event, props.dragPaths, node().name, props.onMove);
      }}
      onClick={(event) => {
        // 拖完紧接着的那次 click 要吞掉，否则松手会顺手打开这一篇
        if (props.renaming || clickSuppressed()) return;
        props.onPick(event);
      }}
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
