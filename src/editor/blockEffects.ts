import { StateEffect } from "@codemirror/state";

/** 提示块类型改写后强制重算块装饰：`[!NOTE]` → `[!IMPORTANT]` 里没有
 *  表格 / 分割线字符，`mayCreateBlock` 会认为"结构没变"而跳过重扫。
 *  单独成模块，编辑动作（calloutEdit）才能只引这个 effect 而不拖进整份渲染代码。 */
export const refreshBlocks = StateEffect.define<null>();
