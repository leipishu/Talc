// Release 触发条件与「从提交信息生成 Release 标题 / 说明」纯函数。
//
// 提交约定（Conventional Commits，scope 必填故使用 chore(release)）：
//   chore(release): 0.1.0-alpha-1
//
//   可选正文直接作为 Release Notes；也可以显式写：
//   Release-Title: 自定义 Release 标题（优先级最高）
//   Release-Notes:
//   - 条目 1
//   - 条目 2

/** 首行是否为 chore(release): 或 chore(release)!:（大小写不敏感）。 */
export function isReleaseCommit(message) {
  const firstLine =
    String(message ?? "")
      .replace(/\r/g, "")
      .split("\n", 1)[0] ?? "";
  return /^chore\(release\)!?:/i.test(firstLine.trim());
}

function isTrailerLine(line) {
  return /^(?:co-authored-by|signed-off-by|reviewed-by|acked-by|acknowledged-by)\s*:/i.test(
    line.trim(),
  );
}

/**
 * 从提交信息提取 Release 标题与说明正文。
 * @param {string} message 完整提交信息（含首行）
 * @param {{ tag: string, version: string }} info
 * @returns {{ title: string, notes: string }}
 */
export function extractReleaseMetadata(message, info) {
  const lines = String(message ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const header = (lines[0] ?? "").trim();
  const rest = lines.slice(1);

  let customTitle = "";
  const withoutMetaLines = [];
  for (const line of rest) {
    const titleMatch = /^\s*Release-Title\s*:\s*(.+?)\s*$/i.exec(line);
    if (titleMatch) {
      customTitle = titleMatch[1];
      continue;
    }
    withoutMetaLines.push(line);
  }

  const notesMarkerIndex = withoutMetaLines.findIndex((line) =>
    /^\s*Release-Notes\s*:/i.test(line),
  );
  let noteLines;
  if (notesMarkerIndex !== -1) {
    const markerLine = withoutMetaLines[notesMarkerIndex];
    const inlinePart = markerLine.replace(/^\s*Release-Notes\s*:\s*/i, "");
    noteLines = [
      ...(inlinePart ? [inlinePart] : []),
      ...withoutMetaLines.slice(notesMarkerIndex + 1),
    ];
  } else {
    noteLines = withoutMetaLines;
  }

  // 去掉首尾空行，过滤署名 trailer 与 `---` 分隔线之后的页脚内容。
  while (noteLines.length > 0 && noteLines[0].trim() === "") noteLines.shift();
  while (noteLines.length > 0 && noteLines[noteLines.length - 1].trim() === "") noteLines.pop();
  const cutIndex = noteLines.findIndex((line) => line.trim() === "---");
  if (cutIndex !== -1 && notesMarkerIndex === -1) {
    // 仅在未显式指定 Release-Notes 块时把 `---` 视为正文结束分隔线。
    noteLines = noteLines.slice(0, cutIndex);
  }
  const cleanLines = noteLines.filter((line) => !isTrailerLine(line));
  while (cleanLines.length > 0 && cleanLines[cleanLines.length - 1].trim() === "") cleanLines.pop();
  while (cleanLines.length > 0 && cleanLines[0].trim() === "") cleanLines.shift();

  const notes = cleanLines.length > 0 ? cleanLines.join("\n") : `- ${header}`;
  const title = customTitle || `Talc ${info.tag}`;
  return { title, notes };
}
