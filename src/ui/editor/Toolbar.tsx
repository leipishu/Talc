import { useMode } from "../../app/modes/context";
import { focusPane, viewFor } from "../../app/modes/store";
import type { LeafId } from "../../app/modes/types";
import { FormatBar } from "../../editor/kit/FormatBar";

/** 博客 / 简单模式的格式栏：改的是自己那一栏的文档。两栏各有自己的实例。 */
export function Toolbar(props: { leafId?: LeafId }) {
  const ctx = useMode();
  return <FormatBar view={() => viewFor(props.leafId ?? focusPane(ctx.id))} mode={ctx.id} />;
}
