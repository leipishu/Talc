import { For, createMemo } from "solid-js";

export interface BarPoint {
  key: string;
  label: string;
  value: number;
}

/** 轻量柱状图：只负责把每日数量画成竖条，字数与提交量共用。 */
export function Bars(props: { points: BarPoint[]; label: string; tone?: "accent" | "git" }) {
  const max = createMemo(() => Math.max(1, ...props.points.map((point) => point.value)));
  const height = (value: number) =>
    value > 0 ? `${Math.max(8, Math.round((value / max()) * 100))}%` : "2px";
  return (
    <div class="wtb-bars" data-tone={props.tone ?? "accent"} role="img" aria-label={props.label}>
      <For each={props.points}>
        {(point) => (
          <div class="wtb-bars__col" title={`${point.label} · ${point.value}`}>
            <span class="wtb-bars__bar" style={{ height: height(point.value) }} />
            <span class="wtb-bars__label">{point.label}</span>
          </div>
        )}
      </For>
    </div>
  );
}
