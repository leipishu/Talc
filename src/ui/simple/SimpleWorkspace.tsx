import { Stage } from "../shell/Stage";
import { SimpleFoot } from "./SimpleFoot";

/** 简单模式：没有侧栏、没有预览。窗口里只有编辑区，右下角一行小字。 */
export function SimpleWorkspace() {
  return (
    <div class="ws ws--simple">
      <Stage />
      <SimpleFoot />
    </div>
  );
}
