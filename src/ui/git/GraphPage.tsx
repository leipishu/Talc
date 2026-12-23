import { GraphWorkspace } from "./GraphWorkspace";
import { useGit } from "./useGit";

/** 提交图的标签页形态：占满整栏，右侧多出提交详情与文件列表。 */
export function GraphPage() {
  const git = useGit();
  return (
    <div class="gpage">
      <GraphWorkspace git={git} variant="page" />
    </div>
  );
}
