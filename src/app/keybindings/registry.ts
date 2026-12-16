import type { ModeId } from "../modes/types";

/** 各模式注册进来的快捷键处理器表。
 *
 *  笔记模式的处理器依赖笔记的 store 与动作，不能塞进共享外壳；于是由笔记
 *  挂载时把处理器表注册进来，共享的快捷键监听按当前模式取表分发。 */
export type CommandHandler = (event: KeyboardEvent) => boolean;
export type CommandHandlers = Record<string, CommandHandler>;

const registry = new Map<ModeId, CommandHandlers>();

export function registerHandlers(mode: ModeId, handlers: CommandHandlers): () => void {
  registry.set(mode, handlers);
  return () => {
    if (registry.get(mode) === handlers) registry.delete(mode);
  };
}

export function handlersOf(mode: ModeId): CommandHandlers {
  return registry.get(mode) ?? {};
}
