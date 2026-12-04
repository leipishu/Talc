import { t } from "../../i18n";
import type { FieldValue } from "../../doc/frontmatter";

function asText(value: FieldValue): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

/** 一行属性：键是只读标签，值可编辑。
 *  用 `onChange`（失焦/回车）而不是 `onInput`——每键重写正文会打乱光标。 */
export function PropRow(props: {
  name: string;
  value: FieldValue;
  onChange: (raw: string) => void;
  onRemove: () => void;
}) {
  return (
    <div class="nprop">
      <span class="nprop__key" title={props.name}>
        {props.name}
      </span>
      <input
        class="nprop__value"
        value={asText(props.value)}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      />
      <button
        class="nprop__del"
        title={t("notes.props.remove")}
        aria-label={t("notes.props.remove")}
        onClick={props.onRemove}
      >
        ×
      </button>
    </div>
  );
}
