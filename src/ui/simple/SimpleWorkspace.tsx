import { PaperEmpty } from "../shell/PaperEmpty";
import { Editor } from "../../editor/Editor";

/** 简单模式：没有工具条、没有侧栏、没有预览。窗口里只有一张纸。 */
export function SimpleWorkspace() {
  return (
    <div class="ws ws--simple">
      <main class="paper">
        <Editor />
        <PaperEmpty />
      </main>
    </div>
  );
}
