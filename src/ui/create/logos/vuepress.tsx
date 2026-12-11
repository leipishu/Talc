import logo from "./vuepress.png?url";

/** VuePress 官方标志。来源：vuejs/vuepress（MIT）的 `docs/.vuepress/public/logo.png`。
 *
 *  只有它没有矢量版：官方仓库里公开的就这一份 400×400 的 PNG。位图按原色显示，
 *  与其余五个单色标志一样，只作"选框架"时的指代，不做二次创作。 */
export function VuePressLogo(props: { size?: number }) {
  return (
    <img
      src={logo}
      width={props.size ?? 16}
      height={props.size ?? 16}
      alt=""
      style={{ "object-fit": "contain" }}
    />
  );
}
