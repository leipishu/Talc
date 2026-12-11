/** Hexo 官方标志。来源：simple-icons（图标本身 CC0 1.0，Hexo 商标归 hexojs 所有）。
 *
 *  这里只作"选框架"时的指代：不改形状、不加装饰，颜色取品牌色（见 frameworks.tsx）。 */
export function HexoLogo(props: { size?: number }) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12.02 0L1.596 6.02l-.02 12L11.978 24l10.426-6.02.02-12zm4.828 17.14l-.96.558-.969-.574V12.99H9.081v4.15l-.96.558-.969-.574V6.854l.964-.552.965.563v4.145h5.838V6.86l.965-.552.964.563z" />
    </svg>
  );
}
