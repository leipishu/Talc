import { createResource } from "solid-js";
import { workspace } from "../store/workspace";
import { indexRev } from "./state";

/** 面板取数据的统一入口：库根 + 键 + 索引 revision 三样一起变才重取。
 *
 *  失败一律退回 `fallback`：索引没就绪、库刚被换掉都会走到这里，
 *  面板显示空态比抛错好——正文还能照常编辑。 */
export function useIndexData<T>(
  key: () => string | null,
  load: (root: string, key: string) => Promise<T>,
  fallback: T,
): () => T {
  const [data] = createResource(
    () => {
      const root = workspace.vault;
      const value = key();
      return root && value !== null ? ([root, value, indexRev()] as const) : null;
    },
    async ([root, value]) => {
      try {
        return await load(root, value);
      } catch {
        return fallback;
      }
    },
  );
  return () => data() ?? fallback;
}
