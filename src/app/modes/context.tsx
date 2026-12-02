import { createContext, useContext, type JSX } from "solid-js";
import {
  focusedText,
  openDoc,
  patch,
  sessions,
  type ModeDef,
  type ModeId,
  type ModeSession,
} from "./index";

export interface ModeContextValue {
  id: ModeId;
  def: ModeDef;
  session: ModeSession;
  patch: (next: Partial<ModeSession>) => void;
  text: () => string;
  openDoc: (path: string | null, content: string) => void;
}

const Ctx = createContext<ModeContextValue>();

/** 外壳把当前模式交给内部组件，面板只认自己的模式，拿不到别人的会话。
 *  外壳用 keyed Show 渲染本组件，所以 id 在整个生命周期内是常量：
 *  卸载时不会把状态写进刚切过去的另一个模式。 */
export function ModeProvider(props: { def: ModeDef; children: JSX.Element }) {
  const id = props.def.id;
  const value: ModeContextValue = {
    id,
    def: props.def,
    get session() {
      return sessions[id];
    },
    patch: (next) => patch(id, next),
    // 面板跟着焦点栏：分屏时大纲/检查/反链要显示你正在写的那一篇
    text: () => focusedText(id),
    openDoc,
  };
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useMode(): ModeContextValue {
  const value = useContext(Ctx);
  if (!value) throw new Error("useMode 必须在 ModeProvider 内使用");
  return value;
}
