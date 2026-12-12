import { For, Show, createEffect } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { parseAnsi } from "./ansi";

/** 终端外观。用令牌而不是写死的深色：浅色主题下硬塞一块黑底最刺眼。 */
const SHELL = {
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-md)",
  background: "var(--bg-inset)",
  overflow: "hidden",
} as const;

const HEAD = {
  display: "flex",
  "align-items": "center",
  gap: "8px",
  padding: "2px 4px 2px 10px",
  "border-bottom": "1px solid var(--stroke)",
  background: "var(--bg-bar)",
} as const;

/** 命令行那一段：等宽、截断、可选中复制。 */
const PROMPT = {
  flex: "1",
  "min-width": "0",
  overflow: "hidden",
  "font-family": "var(--font-mono)",
  "font-size": "11px",
  color: "var(--text-3)",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
} as const;

const BODY = {
  "min-height": "88px",
  "max-height": "320px",
  overflow: "auto",
  padding: "8px 10px",
  "font-family": "var(--font-mono)",
  "font-size": "11.5px",
  "line-height": "1.7",
  color: "var(--text-2)",
  "white-space": "pre-wrap",
  "word-break": "break-all",
} as const;

/** 输出区：一条命令的头部 + 可滚动的正文。
 *
 *  正文按 ANSI 上色（`npm` / `hugo` 都会打颜色），每次拿到新内容自动贴底。
 *  `prompt` 为空时头部只剩清空按钮——服务器没起来的时候没什么可写的。 */
export function DevTerminal(props: {
  prompt: string;
  lines: () => string[];
  empty: string;
  onClear?: () => void;
}) {
  let box: HTMLDivElement | undefined;

  createEffect(() => {
    const fresh = props.lines();
    if (box && fresh) box.scrollTop = box.scrollHeight;
  });

  return (
    <div style={SHELL}>
      <div style={HEAD}>
        <span style={PROMPT} title={props.prompt}>
          {props.prompt ? `$ ${props.prompt}` : t("dev.terminal")}
        </span>
        <Show when={props.onClear && props.lines().length > 0}>
          <Button size="sm" appearance="bare" onClick={props.onClear}>
            {t("dev.clear")}
          </Button>
        </Show>
      </div>
      <Show when={props.lines().length > 0} fallback={<p class="empty-state">{props.empty}</p>}>
        <div style={BODY} ref={box}>
          <For each={props.lines()}>
            {(line) => (
              <div>
                <For each={parseAnsi(line)}>
                  {(span) => (
                    <span
                      style={{
                        color: span.color,
                        "font-weight": span.bold ? "600" : undefined,
                        "text-decoration": span.underline ? "underline" : undefined,
                      }}
                    >
                      {span.text}
                    </span>
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
