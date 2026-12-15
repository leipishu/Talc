import { Show } from "solid-js";
import { t } from "../../i18n";
import { usePreviewHost } from "../../app/export/previewHost";
import { usePreviewData, type PreviewProps } from "../../app/export/previewData";

/** 左侧实时预览：格式 / 选项一变就重新收集资产并请求后端渲染。 */
export function ExportPreview(props: PreviewProps) {
  const { html, loading, error } = usePreviewData(props);
  let host: HTMLDivElement | undefined;
  usePreviewHost(props, html, () => host);

  return (
    <div class="is-export-preview">
      <div class="is-export-preview__host" ref={host} />
      <Show when={props.format === "md"}>
        <pre class="is-export-source">{props.target.text}</pre>
      </Show>
      <Show when={loading()}>
        <div class="is-export-status">{t("export.preview.loading")}</div>
      </Show>
      <Show when={error()}>
        {(message) => <div class="is-export-status is-error">{message()}</div>}
      </Show>
    </div>
  );
}
