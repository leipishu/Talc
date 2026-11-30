import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { replaceDoc } from "../../app/modes/store";
import { readList, readText, setField, splitFrontMatter } from "../../doc/frontmatter";
import { ChipInput } from "../ChipInput";

/** 博客模式下属性不是面板，是纸的抬头：标题、日期、标签直接排在正文上方。 */
export function Headline() {
  const ctx = useMode();
  const present = () => splitFrontMatter(ctx.text()).present;
  const read = (key: string) => readText(ctx.text(), key);
  const write = (key: string, value: string | string[]) =>
    replaceDoc(setField(ctx.text(), key, value));
  const isDraft = () => read("draft") === "true";

  return (
    <Show when={present()}>
      <div class="headline">
        <input
          class="headline__title"
          value={read("title")}
          placeholder="无标题"
          spellcheck={false}
          onInput={(event) => write("title", event.currentTarget.value)}
        />
        <div class="headline__meta">
          <input
            class="headline__date"
            value={read("date")}
            placeholder="日期"
            onChange={(event) => write("date", event.currentTarget.value)}
          />
          <ChipInput
            values={readList(ctx.text(), "tags")}
            placeholder="标签"
            onChange={(next) => write("tags", next)}
          />
          <button
            class="headline__draft"
            classList={{ "is-on": isDraft() }}
            title="切换草稿状态"
            onClick={() => write("draft", isDraft() ? "false" : "true")}
          >
            {isDraft() ? "草稿" : "已发布"}
          </button>
        </div>
      </div>
    </Show>
  );
}
