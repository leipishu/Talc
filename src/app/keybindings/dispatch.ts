import type { ModeId } from "../modes/types";
import { immersive } from "../immersive";
import { settings } from "../settings";
import { COMMANDS, type KeyCommand } from "./commands";
import { comboFromEvent } from "./format";
import { isKeyRecording } from "./recording";
import type { CommandHandlers } from "./registry";
import { effectiveBindings } from "./store";

export type KeyMode = ModeId | "home";
export type { CommandHandler, CommandHandlers } from "./registry";

function applies(def: KeyCommand, mode: KeyMode): boolean {
  if (mode === "home") return true;
  return !def.modes || def.modes.includes(mode);
}

/** 沉浸写作里屏蔽依赖隐藏界面的命令；用户把侧栏留在沉浸模式时重新放行。 */
function allowedInImmersive(def: KeyCommand): boolean {
  if (!immersive()) return true;
  if (def.needsSidebar && !settings().immersive.keepSidebar) return false;
  return true;
}

/** 某个模式下与组合串匹配的全部命令（按命令表顺序，冲突时靠前者生效）。 */
export function matchingCommands(mode: KeyMode, combo: string): KeyCommand[] {
  return COMMANDS.filter((def) => applies(def, mode) && effectiveBindings(def.id).includes(combo));
}

/** 快捷键总入口：把键盘事件翻译成命令并交给当前模式的处理器。
 *  处理器返回 true 表示已经消费；返回 false 则继续尝试下一个匹配命令，
 *  都不认时事件原样留给编辑器与输入框。 */
export function dispatchKey(
  event: KeyboardEvent,
  mode: KeyMode,
  handlers: CommandHandlers,
): boolean {
  if (event.defaultPrevented || isKeyRecording()) return false;
  const ctrl = event.ctrlKey || event.metaKey;
  if (!ctrl && !event.altKey && !/^F([1-9]|1[0-2])$/.test(event.key)) return false;
  const combo = comboFromEvent(event);
  if (!combo) return false;

  for (const def of matchingCommands(mode, combo)) {
    if (!allowedInImmersive(def)) continue;
    const handler = handlers[def.id];
    if (!handler) continue;
    if (handler(event)) {
      event.preventDefault();
      return true;
    }
  }
  return false;
}
