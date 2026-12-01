import { For, Show, createMemo, createSignal } from "solid-js";
import { newNote, openFolder, readInto } from "../app/document";
import { renaming, setRenaming } from "../app/fileOps";
import { useMode } from "../app/modes/context";
import { vault } from "../app/vault";
import { isDesktop, type VaultNode } from "../ipc";
import { t } from "../i18n";
import { IconChevron, IconPlus } from "./icons";
import { RenameInput } from "./RenameInput";

/** 目录折叠：记被收起的路径，子孙全部跳过。 */
function visible(nodes: VaultNode[], closed: Set<string>): VaultNode[] {
  const out: VaultNode[] = [];
  let skipDepth: number | null = null;

  for (const node of nodes) {
    if (skipDepth !== null && node.depth > skipDepth) continue;
    skipDepth = null;
    out.push(node);
    if (node.kind === "dir" && closed.has(node.path)) skipDepth = node.depth;
  }
  return out;
}

function NewFileRow() {
  const [name, setName] = createSignal("");

  const submit = async () => {
    const path = await newNote(name());
    setName("");
    if (path) await readInto(path);
  };

  return (
    <div class="tree-new">
      <input
        class="tree-new__input"
        placeholder={t("tree.newPlaceholder")}
        value={name()}
        onInput={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
          if (event.key === "Escape") setName("");
        }}
      />
      <button class="icon-btn" title={t("tree.create")} onClick={() => void submit()}>
        <IconPlus size={13} />
      </button>
    </div>
  );
}

function Row(props: { node: VaultNode; closed: boolean; onToggle: () => void }) {
  const ctx = useMode();
  const editing = () => renaming() === props.node.path;

  return (
    <div
      class="node"
      classList={{
        "is-on": props.node.path === ctx.session.docPath,
        "is-dir": props.node.kind === "dir",
      }}
      style={{ "padding-left": `${4 + props.node.depth * 12}px` }}
      onClick={() => {
        if (editing()) return;
        if (props.node.kind === "dir") props.onToggle();
        else void readInto(props.node.path);
      }}
      onDblClick={(event) => {
        event.preventDefault();
        setRenaming(props.node.path);
      }}
      title={isDesktop ? props.node.path : undefined}
      data-menu={props.node.kind === "file" ? "file" : undefined}
      data-path={props.node.kind === "file" ? props.node.path : undefined}
    >
      <Show
        when={props.node.kind === "dir"}
        fallback={<span class="node__chev node__chev--empty" />}
      >
        <span class="node__chev" classList={{ "is-closed": props.closed }}>
          <IconChevron size={10} />
        </span>
      </Show>

      <Show when={editing()} fallback={<span class="node__name">{props.node.name}</span>}>
        <RenameInput path={props.node.path} initial={props.node.name.replace(/\.mdx?$/i, "")} />
      </Show>
    </div>
  );
}

export function FileTree() {
  const ctx = useMode();
  const [closed, setClosed] = createSignal<Set<string>>(new Set());

  const nodes = createMemo(() => visible(vault()?.nodes ?? [], closed()));

  const toggle = (path: string) => {
    const next = new Set(closed());
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setClosed(next);
  };

  return (
    <div class="tree">
      <Show
        when={ctx.session.root}
        fallback={
          <div class="panel-empty">
            <p>{t("tree.noVault")}</p>
            <button class="btn" onClick={() => void openFolder()}>
              {t("article.openFolder")}
            </button>
          </div>
        }
      >
        <NewFileRow />
        <Show when={nodes().length > 0} fallback={<p class="bl-empty">{t("tree.empty")}</p>}>
          <For each={nodes()}>
            {(node) => (
              <Row
                node={node}
                closed={closed().has(node.path)}
                onToggle={() => toggle(node.path)}
              />
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}
