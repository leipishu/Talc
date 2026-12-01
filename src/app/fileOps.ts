import { createSignal } from "solid-js";

/** 正在原地改名的文件路径；同一时间只允许一个。 */
export const [renaming, setRenaming] = createSignal<string | null>(null);
