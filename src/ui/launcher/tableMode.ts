export type TableMode = "grid" | "list";

export const TABLE_KEY = "talc.launcher.tableMode";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function parseTableMode(saved: string | null): TableMode {
  return saved === "grid" ? "grid" : "list";
}

/** 未知值、坏数据与禁用存储都回列表，启动台不因一份偏好读不出来而停摆。 */
export function readTableMode(source: StorageLike | null = defaultStorage()): TableMode {
  try {
    return parseTableMode(source?.getItem(TABLE_KEY) ?? null);
  } catch {
    return "list";
  }
}

export function writeTableMode(
  next: TableMode,
  target: StorageLike | null = defaultStorage(),
): void {
  try {
    target?.setItem(TABLE_KEY, next);
  } catch {
    // 配额不足时只影响本次会话
  }
}
