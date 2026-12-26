import { encodingOf } from "../doc/encoding";
import { fileStamp } from "../ipc";
import { writeGuardFor, type WriteGuard } from "./diskChange";
import { sessions } from "./modes/store";
import type { ModeId } from "./modes/types";
import { currentStamp } from "./watch";

/** 组装写盘守卫：已知指纹优先；首次保存（另存为等）现查一次，把写入绑定到当前磁盘版本。 */
export async function writeGuardForTarget(id: ModeId, target: string): Promise<WriteGuard> {
  const expectedMtime = currentStamp(target)?.mtime ?? (await fileStamp(target)).mtime;
  return writeGuardFor({
    modeId: id,
    root: sessions[id].root,
    target,
    expectedMtime,
    encoding: encodingOf(target),
  });
}
