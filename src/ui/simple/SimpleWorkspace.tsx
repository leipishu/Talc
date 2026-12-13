import { Stage } from "../shell/Stage";
import { SimpleFoot } from "./SimpleFoot";

/** 简单模式：没有侧栏，窗口里只有编辑区与右下角一行小字。
 *  源码模式的排版预览由 `Stage` 自带，与博客共用同一条路径。 */
export function SimpleWorkspace() {
  return (
    <div class="ws ws--simple">
      <Stage />
      <SimpleFoot />
    </div>
  );
}
