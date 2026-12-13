import { Decoration, WidgetType } from "@codemirror/view";
import { scanShortcodes } from "../ext/emoji";
import type { Sink } from "./marks";

/** shortcode 换成字符本身。 */
class EmojiWidget extends WidgetType {
  constructor(private readonly emoji: string) {
    super();
  }

  override eq(other: EmojiWidget): boolean {
    return other.emoji === this.emoji;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-emoji";
    span.textContent = this.emoji;
    return span;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** `:rocket:` 之类的 shortcode：直观模式换成字符，混合模式保持原文。 */
export function pushShortcodes(sink: Sink, hideMarks: boolean): { from: number; to: number }[] {
  if (!hideMarks) return [];
  const text = sink.state.doc.sliceString(sink.clip.from, sink.clip.to);
  const found = scanShortcodes(text, sink.clip.from);
  for (const short of found) {
    sink.out.push(
      Decoration.replace({ widget: new EmojiWidget(short.emoji) }).range(short.from, short.to),
    );
  }
  return found;
}
