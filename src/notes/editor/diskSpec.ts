import { Transaction, type TransactionSpec } from "@codemirror/state";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";

export interface DiskTextOptions {
  /** 是否进撤销栈。外部自动重载与冲突「载入磁盘」传 false：
   *  防止重载后按一次 Ctrl+Z 把旧版本撤回来又被自动保存写回磁盘。 */
  addToHistory?: boolean;
}

/** 整篇替换的事务规格（纯函数，不依赖 store / DOM，便于直接测撤销语义）。 */
export function diskTextSpec(
  current: string,
  text: string,
  addToHistory: boolean,
): TransactionSpec {
  return {
    changes: { from: 0, to: current.length, insert: text },
    // 磁盘上的版本可能改了 front-matter：程序化整篇替换，走保护的白名单
    userEvent: FRONT_MATTER_WRITE,
    ...(addToHistory ? {} : { annotations: Transaction.addToHistory.of(false) }),
  };
}
