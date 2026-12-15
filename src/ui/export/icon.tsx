/** 导出图标：一个向下出纸的箭头。
 *
 *  单独成文件而不是塞进 `ui/icons.tsx`：那个文件已经在 300 行的上限上，
 *  再加一个图标就会越线（ESLint max-lines）。 */

export function IconExport(props: { size?: number }) {
  const size = props.size ?? 16;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.4v7.2M5.2 6.8L8 9.6l2.8-2.8" />
      <path d="M2.8 11.2v1.4a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-1.4" />
    </svg>
  );
}
