import { For, Show } from "solid-js";
import type { GraphRow } from "../../ipc";
import { IconBranch, IconCheck, IconTag } from "../icons";
import { laneColor, ROW_H, rowGeometry } from "./graphGeometry";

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

function GraphCanvas(props: { row: GraphRow; maxLane: number }) {
  const geo = () => rowGeometry(props.row, props.maxLane);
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
            stroke-width={path.kind === "through" ? 1.5 : 1.6}
            stroke-linecap="round"
          />
        )}
      </For>
      <circle
        cx={geo().node.x}
        cy={geo().node.y}
        r={3.4}
        fill={laneColor(geo().node.color)}
        stroke="var(--bg-elevated)"
        stroke-width={1.2}
      />
    </svg>
  );
}

/** 一行的提交图：左列 SVG 泳道，右侧主题、引用徽章、作者与日期。 */
export function GraphRowView(props: {
  row: GraphRow;
  maxLane: number;
  top: number;
  selected: boolean;
  compact?: boolean;
  onSelect: (hash: string) => void;
}) {
  const row = () => props.row;
  return (
    <button
      type="button"
      class="ggraph__row"
      classList={{ "is-on": props.selected, "is-compact": props.compact === true }}
      style={{ transform: `translateY(${props.top}px)` }}
      title={row().commit.hash}
      onClick={() => props.onSelect(row().commit.hash)}
    >
      <span class="ggraph__cell">
        <GraphCanvas row={row()} maxLane={props.maxLane} />
      </span>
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
