/** 检查器与封面详情共用的一行元信息：左标签右值，值可等宽换行。 */
export function MetaRow(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        gap: "8px",
        "font-size": "var(--fs-meta)",
        color: "var(--text-2)",
      }}
    >
      <span style={{ flex: "none", width: "64px", color: "var(--text-3)" }}>{props.label}</span>
      <span
        style={{
          "min-width": "0",
          "word-break": "break-all",
          color: "var(--text-1)",
          "font-family": props.mono ? "var(--font-mono)" : "inherit",
        }}
      >
        {props.value}
      </span>
    </div>
  );
}
