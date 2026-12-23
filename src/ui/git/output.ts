import { createSignal } from "solid-js";
import type { GitOutcome } from "../../ipc";

/** 最近 20 次 Git 写操作的结果，供「Git 输出」对话框查看。
 *  只放在内存里：重启后不需要保留，失败原因当场看得到就够了。 */
export interface OutputEntry {
  id: number;
  time: number;
  label: string;
  kind: GitOutcome["kind"];
  code: string;
  message: string;
  output: string;
}

const [entries, setEntries] = createSignal<OutputEntry[]>([]);
let nextId = 1;

export function gitOutput(): OutputEntry[] {
  return entries();
}

export function logOutcome(label: string, outcome: GitOutcome): void {
  const entry: OutputEntry = {
    id: nextId++,
    time: Date.now(),
    label,
    kind: outcome.kind,
    code: outcome.code,
    message: outcome.message,
    output: outcome.output,
  };
  setEntries((previous) => [entry, ...previous].slice(0, 20));
}
