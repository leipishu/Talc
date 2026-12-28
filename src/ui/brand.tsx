import { createUniqueId } from "solid-js";
import type { JSX } from "solid-js";

/** 品牌资产：滑石标记 + 描线字样。两处都用 currentColor，跟着主题走。 */

const STONE =
  "M3.183 12.998Q2.5 12.2 2.942 11.248L4.763 7.326Q5.1 6.6 5.725 6.1L8.936 3.531Q9.6 3 10.442 2.884L14.558 2.316Q15.4 2.2 16.122 2.648L20.435 5.325Q21.2 5.8 21.226 6.7L21.372 11.65Q21.4 12.6 20.873 13.39L17.499 18.451Q17 19.2 16.137 19.454L11.159 20.918Q10.2 21.2 9.55 20.44Z";

const FACETS: [string, string][] = [
  ["M2.5 12.2 5.1 6.6 9.6 3 11.8 8.6Z", "#f4faf2"],
  ["M9.6 3 15.4 2.2 21.2 5.8 15.6 12.8 11.8 8.6Z", "#d5e7d3"],
  ["M21.2 5.8 21.4 12.6 17 19.2 15.6 12.8Z", "#9fb9a5"],
  ["M2.5 12.2 11.8 8.6 9.2 13.8Z", "#d6e7d4"],
  ["M11.8 8.6 9.2 13.8 15.6 12.8Z", "#b0c8b3"],
  ["M2.5 12.2 9.2 13.8 10.2 21.2Z", "#9cb5a2"],
  ["M9.2 13.8 15.6 12.8 17 19.2 10.2 21.2Z", "#7e9887"],
];

export function TalcMark(props: { size?: number }): JSX.Element {
  const s = props.size ?? 20;
  const id = createUniqueId();
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <path d={STONE} />
        </clipPath>
      </defs>
      <g clip-path={`url(#${id})`}>
        <rect width="24" height="24" fill="#9db6a2" />
        {FACETS.map(([d, fill]) => (
          <path d={d} fill={fill} />
        ))}
        <path
          d="M2.5 12.2 11.8 8.6 9.6 3"
          stroke="#fff"
          stroke-opacity=".5"
          stroke-width=".22"
          fill="none"
        />
        <path
          d="M11.8 8.6 9.2 13.8 15.6 12.8 11.8 8.6"
          stroke="#fff"
          stroke-opacity=".2"
          stroke-width=".18"
          fill="none"
        />
      </g>
    </svg>
  );
}
