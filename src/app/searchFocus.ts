import { createSignal } from "solid-js";

/** 「把焦点送到侧栏的搜索面板」。
 *
 *  Ctrl+K 只 bump 一个序号，面板自己监听。启动包因此不必知道面板在哪、
 *  长什么样——面板是异步块，键盘层不该为它把整条搜索链路拉进首屏。 */
const [seq, setSeq] = createSignal(0);

/** 序号：变化即表示"再来一次焦点"。0 表示从没有人要求过。 */
export const searchFocus = seq;

export function focusSearchPanel(): void {
  setSeq((value) => value + 1);
}
