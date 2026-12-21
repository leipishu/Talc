import { Show, createEffect, createSignal, on } from "solid-js";
import { t } from "../../../i18n";

/** 16:9 封面缩略图。加载失败（图床防盗链、路径失效）时显示占位文案，不破版。 */
export function CoverThumb(props: {
  src: string | null;
  alt?: string;
  label?: string;
  radius?: string;
}) {
  const [failed, setFailed] = createSignal(false);

  createEffect(
    on(
      () => props.src,
      () => setFailed(false),
      { defer: true },
    ),
  );

  const show = () => Boolean(props.src) && !failed();

  return (
    <div
      style={{
        width: "100%",
        "aspect-ratio": "16 / 9",
        background: "var(--bg-inset)",
        "border-radius": props.radius ?? "var(--r-md)",
        overflow: "hidden",
        display: "flex",
        "align-items": "center",
        "justify-content": "center",
      }}
    >
      <Show
        when={show()}
        fallback={
          <span
            style={{
              "font-size": "var(--fs-meta)",
              color: "var(--text-3)",
              padding: "4px 8px",
              "text-align": "center",
            }}
          >
            {props.label ?? t("covers.noCover")}
          </span>
        }
      >
        <img
          src={props.src ?? ""}
          alt={props.alt ?? ""}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: "100%", height: "100%", "object-fit": "cover", display: "block" }}
        />
      </Show>
    </div>
  );
}
