import { Show } from "solid-js";
import { Leaf } from "./Leaf";
import { PaneSplitter } from "./PaneSplitter";
import { isLeaf } from "./layoutTree";
import type { LayoutNode, LeafNode, SplitNode } from "./layoutTree";

function SplitPane(props: { node: SplitNode }) {
  const style = () =>
    props.node.dir === "row"
      ? { "grid-template-columns": `${props.node.ratio}fr 5px ${1 - props.node.ratio}fr` }
      : { "grid-template-rows": `${props.node.ratio}fr 5px ${1 - props.node.ratio}fr` };

  return (
    <div class="npane" classList={{ "is-col": props.node.dir === "col" }} style={style()}>
      <PaneNode node={props.node.first} />
      <PaneSplitter splitId={props.node.id} dir={props.node.dir} />
      <PaneNode node={props.node.second} />
    </div>
  );
}

/** 递归渲染布局树。叶子与分屏各自成组件，拖动比例时只重渲染分屏那一层。 */
export function PaneNode(props: { node: LayoutNode }) {
  const leaf = (): LeafNode | null => (isLeaf(props.node) ? props.node : null);
  const split = (): SplitNode | null => (isLeaf(props.node) ? null : props.node);

  return (
    <Show
      when={leaf()}
      fallback={<Show when={split()}>{(node) => <SplitPane node={node()} />}</Show>}
    >
      {(node) => <Leaf leafId={node().id} />}
    </Show>
  );
}
