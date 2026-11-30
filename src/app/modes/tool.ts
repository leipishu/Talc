import type { ModeDef, ToolDef } from "./types";

/** 会话里记的是工具 id；空串表示用该模式的第一个工具。 */
export function pickTool(def: ModeDef, id: string): ToolDef | undefined {
  return def.tools.find((item) => item.id === id) ?? def.tools[0];
}
