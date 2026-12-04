import { createSignal } from "solid-js";
import { setWorkspace } from "../store/workspace";

/** 从别的面板发起一次搜索（点标签、点书签里的查询）。
 *  用信号而不是把查询串塞进 store：搜索框是局部状态，只有"外面让它搜什么"需要共享。 */
export const [searchSeed, setSearchSeed] = createSignal("");

export function searchFor(query: string): void {
  setSearchSeed(query);
  setWorkspace("left", "view", "search");
  setWorkspace("left", "open", true);
}
