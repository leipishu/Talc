/** 把 IPC 抛出来的错误码变成一句能看的文案用的。 */
export function codeOf(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  return typeof code === "string" ? code : "unknown";
}
