import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";
import { SimpleFoot } from "./SimpleFoot";

/** 简单模式：没有侧栏、没有预览。窗口里只有一张纸，右下角一行小字。 */
export function SimpleWorkspace() {
  return (
    <div class="ws ws--simple">
      <main class="paper">
        <EditorSurface />
        <PaperEmpty />
      </main>
      <SimpleFoot />
    </div>
  );
}
