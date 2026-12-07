import type { JSX } from "solid-js";

/** 活动条：44px 宽的图标条，笔记与博客共用同一条。
 *
 *  以前两个模式各长各的——笔记是左侧图标条，博客是侧栏顶上一排文字标签，
 *  同一件事（切换侧栏内容）在两处长得不一样，选中态也各画各的。现在只剩
 *  这一份实现，选中样式也只有一处（`.rail__btn.is-on`，见 styles/app.css）。
 *
 *  组件只管容器与按钮：图标、顺序、哪些置底，由各模式自己排——笔记要放
 *  日记、图谱这类动作，博客只放工具。 */
export function Rail(props: { label: string; children: JSX.Element }) {
  return (
    <nav class="rail" aria-label={props.label}>
      {props.children}
    </nav>
  );
}

/** 一个图标按钮。`on` 传访问器而不是布尔值：`classList` 与 `aria-pressed`
 *  要在状态变化时自己更新，传值会在渲染那一刻定格。 */
export function RailButton(props: {
  label: string;
  icon: JSX.Element;
  onClick: () => void;
  on?: () => boolean;
  tour?: string;
}) {
  return (
    <button
      class="rail__btn"
      classList={{ "is-on": props.on?.() ?? false }}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.on?.() ?? false}
      data-tour={props.tour}
      onClick={props.onClick}
    >
      {props.icon}
    </button>
  );
}

/** 把后面的按钮推到条底：设置、收起这类全局动作不该和视图入口挤在一起。 */
export function RailGap() {
  return <div class="rail__gap" />;
}
