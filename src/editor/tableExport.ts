import type { EditorView } from "@codemirror/view";
import type { TableData } from "./tableWidget";

/** 表格工具条上的"导出"要落到哪个文件上，只有编辑器自己知道（分屏时两栏各是各的）。
 *
 *  编辑器层不 import 应用层：这里只留一个按视图索引的注册表，应用在挂载
 *  `Editor` 时登记、卸载时注销。反过来做（编辑器直接调 app）会让编辑器的
 *  单元测试把整个 IPC 层拖进来。 */
export type TableExportHandler = (data: TableData) => void;

const handlers = new Map<EditorView, TableExportHandler>();

export function setTableExport(view: EditorView, handler: TableExportHandler): () => void {
  handlers.set(view, handler);
  return () => {
    handlers.delete(view);
  };
}

export function requestTableExport(view: EditorView, data: TableData): void {
  handlers.get(view)?.(data);
}
