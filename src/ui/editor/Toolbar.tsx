import { useMode } from "../../app/modes/context";
import { viewFor } from "../../app/modes/store";
import type { Pane } from "../../app/modes/types";
import { FormatBar } from "../../editor/kit/FormatBar";

/** 博客 / 简单模式的格式栏：改的是自己那一栏的文档。两栏各有自己的实例。 */
export function Toolbar(props: { pane?: Pane }) {
  const ctx = useMode();
  return <FormatBar view={() => viewFor(props.pane ?? "main")} mode={ctx.id} />;
}
