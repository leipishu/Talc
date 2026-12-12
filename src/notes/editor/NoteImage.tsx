import { createEffect, createSignal } from "solid-js";
import { assetLabel, resolveAsset } from "../../editor/assets";
import { failCard } from "../../editor/imageFail";

/** 图片标签的正文：只显示这张图。
 *
 *  图片不是文本，按文本读进来是乱码；这里直接把它画出来，加载失败仍然换成
 *  同一张占位卡（写明原因、可重载），和编辑器、预览里的一致。 */
export function NoteImage(props: { path: string }) {
  const [nonce, setNonce] = createSignal(0);
  let host: HTMLDivElement | undefined;

  const draw = (): void => {
    if (!host) return;
    const path = props.path;
    const img = document.createElement("img");
    img.alt = assetLabel(path);
    img.src = resolveAsset(path);
    img.addEventListener(
      "error",
      () => {
        host?.replaceChildren(
          failCard({
            src: path,
            alt: assetLabel(path),
            retry: () => setNonce(nonce() + 1),
          }),
        );
      },
      { once: true },
    );
    host.replaceChildren(img);
  };

  // 路径变了、或者点了"重载"，都重新画一遍
  createEffect(() => {
    void nonce();
    void props.path;
    draw();
  });

  return (
    <div
      class="nimage"
      ref={(el) => {
        host = el;
      }}
    />
  );
}
