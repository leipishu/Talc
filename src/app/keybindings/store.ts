import { settings, updateSettings } from "../settings";
import { COMMAND_BY_ID, COMMANDS, type KeyCommand } from "./commands";
import { displayCombos, normalizeCombo } from "./format";
import { setRecording } from "./recording";
import type { ModeId } from "../modes/types";

const ALL_MODES: ModeId[] = ["blog", "notes", "simple"];

/** 用户改键的存储形状：没有键 = 用默认；null = 清空；字符串 = 自定义组合。 */
export type BindingOverrides = Record<string, string | null>;

/** 当前生效的绑定：有自定义就用自定义（null 视为空），否则用默认列表。 */
export function effectiveBindings(id: string): string[] {
  const overrides = settings().keybindings;
  if (Object.hasOwn(overrides, id)) {
    const value = overrides[id];
    if (value === null) return [];
    const normalized = normalizeCombo(value);
    if (normalized) return [normalized];
  }
  return COMMAND_BY_ID.get(id)?.defaults ?? [];
}

export function bindingLabel(id: string): string {
  return displayCombos(effectiveBindings(id));
}

function overlaps(a?: ModeId[], b?: ModeId[]): boolean {
  const left = a ?? ALL_MODES;
  const right = b ?? ALL_MODES;
  return left.some((mode) => right.includes(mode));
}

/** 某个组合与哪些命令冲突：只在模式有交集时算冲突。 */
export function conflictFor(id: string, combo: string): KeyCommand | null {
  const self = COMMAND_BY_ID.get(id);
  if (!self) return null;
  for (const other of COMMANDS) {
    if (other.id === id) continue;
    if (!overlaps(self.modes, other.modes)) continue;
    if (effectiveBindings(other.id).includes(combo)) return other;
  }
  return null;
}

export function conflictsOf(id: string): KeyCommand[] {
  const found: KeyCommand[] = [];
  for (const combo of effectiveBindings(id)) {
    const other = conflictFor(id, combo);
    if (other && !found.some((item) => item.id === other.id)) found.push(other);
  }
  return found;
}

function commit(next: BindingOverrides): void {
  updateSettings({ keybindings: next });
}

/** 改一条命令的键：combo 为 null 表示清空（禁用该快捷键）。 */
export function setBinding(id: string, combo: string | null): void {
  if (!COMMAND_BY_ID.has(id)) return;
  const next: BindingOverrides = { ...settings().keybindings };
  if (combo === null) {
    next[id] = null;
  } else {
    const normalized = normalizeCombo(combo);
    if (!normalized) return;
    next[id] = normalized;
  }
  commit(next);
}

export function resetBinding(id: string): void {
  const next: BindingOverrides = { ...settings().keybindings };
  delete next[id];
  commit(next);
}

export function resetAllBindings(): void {
  commit({});
}

/** 正在录制新快捷键的命令 id。录制期间所有快捷键分发都让路，
 *  否则按下的组合会先被全局处理器吃掉。 */
export { isKeyRecording, recording } from "./recording";

export function startRecording(id: string): void {
  setRecording(id);
}

export function stopRecording(): void {
  setRecording(null);
}
