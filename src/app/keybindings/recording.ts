import { createSignal } from "solid-js";

/** 快捷键录制状态。单独成模块是为了让笔记首屏只拿到这一颗信号，
 *  不必把整份命令表与设置模块拖进笔记 chunk。 */
const [recording, setRecording] = createSignal<string | null>(null);

export { recording, setRecording };

export function isKeyRecording(): boolean {
  return recording() !== null;
}
