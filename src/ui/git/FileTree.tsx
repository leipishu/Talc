import { For, Show, createMemo, createSignal } from "solid-js";
import type { FileStat } from "../../ipc";
import { IconChevronDown, IconFolder } from "../icons";

interface TreeNode {
  name: string;
  path: string;
  children: TreeNode[];
  file?: FileStat;
}

function buildTree(files: FileStat[]): TreeNode[] {
  const roots: TreeNode[] = [];
  for (const file of files) {
    const parts = file.path.split("/");
    let level = roots;
    let prefix = "";
    for (const [index, part] of parts.entries()) {
      prefix = prefix ? `${prefix}/${part}` : part;
      const last = index === parts.length - 1;
      let node = level.find(
        (item) => item.name === part && (last ? item.file !== undefined : item.file === undefined),
      );
      if (!node) {
        node = { name: part, path: prefix, children: [] };
        level.push(node);
      }
      if (last) node.file = file;
      level = node.children;
    }
  }
  const sort = (nodes: TreeNode[]): void => {
    nodes.sort((a, b) => {
      const dirA = a.file === undefined ? 0 : 1;
      const dirB = b.file === undefined ? 0 : 1;
      return dirA - dirB || a.name.localeCompare(b.name);
    });
    for (const node of nodes) sort(node.children);
  };
  sort(roots);
  return roots;
}

function TreeRow(props: {
  node: TreeNode;
  depth: number;
  collapsed: () => Set<string>;
  onToggle: (path: string) => void;
  onPick: (path: string) => void;
}) {
  const node = () => props.node;
  const isDir = () => node().file === undefined;
  const closed = () => isDir() && props.collapsed().has(node().path);
  const activate = () => (isDir() ? props.onToggle(node().path) : props.onPick(node().path));

  return (
    <>
      <button
        type="button"
        class="gft__row"
        style={{ "padding-left": `${props.depth * 14 + 6}px` }}
        title={node().path}
        onClick={activate}
      >
        <span class="gft__chev" classList={{ "is-closed": closed() }}>
          <Show when={isDir()}>
            <IconChevronDown size={11} />
          </Show>
        </span>
        <Show when={isDir()}>
          <IconFolder size={12} />
        </Show>
        <span class="gft__name">{node().name}</span>
        <Show when={node().file}>
          {(file) => (
            <span class="gft__flag dvs__flag" data-status={file().status}>
              {file().status}
            </span>
          )}
        </Show>
      </button>
      <Show when={isDir() && !closed()}>
        <For each={node().children}>
          {(child) => (
            <TreeRow
              node={child}
              depth={props.depth + 1}
              collapsed={props.collapsed}
              onToggle={props.onToggle}
              onPick={props.onPick}
            />
          )}
        </For>
      </Show>
    </>
  );
}

/** 提交改动的文件树：目录可折叠，文件右侧是状态字母，点击文件交给调用方打开差异。 */
export function FileTree(props: { files: FileStat[]; onPick: (path: string) => void }) {
  const tree = createMemo(() => buildTree(props.files));
  const [collapsed, setCollapsed] = createSignal<Set<string>>(new Set());

  const toggle = (path: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <div class="gft">
      <For each={tree()}>
        {(node) => (
          <TreeRow
            node={node}
            depth={0}
            collapsed={collapsed}
            onToggle={toggle}
            onPick={props.onPick}
          />
        )}
      </For>
    </div>
  );
}
