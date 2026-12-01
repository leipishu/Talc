import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";

/** 简单模式：没有工具条、没有侧栏、没有预览。窗口里只有一张纸。 */
export function SimpleWorkspace() {
  return (
    <div class="ws ws--simple">
      <main class="paper">
        <EditorSurface />
        <PaperEmpty />
      </main>
    </div>
  );
}
