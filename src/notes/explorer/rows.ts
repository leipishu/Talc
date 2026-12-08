import { flattenVault, searchVault } from "../../ui/tree/flatten";
import type { TreeRow } from "../../ui/tree/flatten";

export type Row = TreeRow;

/** 行高必须与 CSS 的 `--n-row` 一致（notes.css）；虚拟滚动的位移全靠它换算。 */
export const ROW = 26;

export const flatten = flattenVault;
export const search = searchVault;
