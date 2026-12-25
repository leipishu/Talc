import { For, Show } from "solid-js";
import type { GraphRow } from "../../ipc";
import { IconBranch, IconCheck, IconTag } from "../icons";
import { laneColor, ROW_H, rowGeometry, rowMaxLane, type GraphNode } from "./graphGeometry";

function LabelBadge(props: { name: string; kind: string; head: boolean }) {
  return (
    <span class="ggraph__badge" data-kind={props.kind} classList={{ "is-head": props.head }}>
      {props.head ? (
        <IconCheck size={10} />
      ) : props.kind === "tag" ? (
        <IconTag size={10} />
      ) : (
        <IconBranch size={10} />
      )}
      {props.name}
    </span>
  );
}

/** 节点：普通提交是实心圆，合并提交是圆环套圆点，HEAD 是空心圆环。 */
function NodeShape(props: { node: GraphNode }) {
  const cx = () => props.node.x;
  const cy = () => props.node.y;
  const color = () => laneColor(props.node.color);
  return (
    <g>
      <circle cx={cx()} cy={cy()} r={6.5} fill="var(--ggraph-node-bg)" />
      <Show
        when={props.node.kind === "head"}
        fallback={
          <Show
            when={props.node.kind === "merge"}
            fallback={<circle cx={cx()} cy={cy()} r={4.2} fill={color()} />}
          >
            <circle cx={cx()} cy={cy()} r={4.5} fill="none" stroke={color()} stroke-width={1.8} />
            <circle cx={cx()} cy={cy()} r={2} fill={color()} />
          </Show>
        }
      >
        <circle cx={cx()} cy={cy()} r={4.8} fill="none" stroke={color()} stroke-width={1.8} />
      </Show>
    </g>
  );
}

function GraphCanvas(props: { row: GraphRow }) {
  const geo = () => rowGeometry(props.row, rowMaxLane(props.row));
  return (
    <svg
      class="ggraph__svg"
      width={geo().width}
      height={ROW_H}
      viewBox={`0 0 ${geo().width} ${ROW_H}`}
      aria-hidden="true"
    >
      <For each={geo().paths}>
        {(path) => (
          <path
            d={path.d}
            fill="none"
            stroke={laneColor(path.color)}
            stroke-width={1.5}
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        )}
      </For>
      <NodeShape node={geo().node} />
    </svg>
  );
}

/** 一行的提交图：左列 SVG 泳道，右侧主题、引用徽章、作者与日期。 */
export function GraphRowView(props: {
  row: GraphRow;
  top: number;
  selected: boolean;
  compact?: boolean;
  onSelect: (hash: string) => void;
  onHover?: (row: GraphRow, rect: DOMRect) => void;
  onHoverEnd?: () => void;
}) {
  const row = () => props.row;
  return (
    <button
      type="button"
      class="ggraph__row"
      classList={{ "is-on": props.selected, "is-compact": props.compact === true }}
      style={{ transform: `translateY(${props.top}px)` }}
      onClick={() => props.onSelect(row().commit.hash)}
      onMouseEnter={(event) => props.onHover?.(row(), event.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => props.onHoverEnd?.()}
      onFocus={(event) => props.onHover?.(row(), event.currentTarget.getBoundingClientRect())}
      onBlur={() => props.onHoverEnd?.()}
    >
      <GraphCanvas row={row()} />
      <span class="ggraph__subject">{row().commit.subject}</span>
      <span class="ggraph__labels">
        <For each={row().commit.labels.slice(0, 3)}>
          {(label) => <LabelBadge name={label.name} kind={label.kind} head={label.is_head} />}
        </For>
      </span>
      <Show when={!props.compact}>
        <span class="ggraph__author">
          {row().commit.labels.some((label) => label.kind === "local" && !label.is_head) && (
            <IconBranch size={10} />
          )}
          {row().commit.author}
        </span>
        <span class="ggraph__date">{row().commit.date}</span>
      </Show>
    </button>
  );
}
