/** ANSI 颜色 → 一组在深色背景上可读的固定色。
 *
 *  日志里出现 `\x1b[32mINFO\x1b[39m` 这种东西时，原样打印就是一堆乱码；
 *  这里把 SGR 序列翻译成 span，交给渲染层上色。 */
const FG: Record<number, string> = {
  30: "#5c6370",
  31: "#e06c75",
  32: "#98c379",
  33: "#e5c07b",
  34: "#61afef",
  35: "#c678dd",
  36: "#56b6c2",
  37: "#dcdfe4",
  90: "#7f848e",
  91: "#e06c75",
  92: "#98c379",
  93: "#e5c07b",
  94: "#61afef",
  95: "#c678dd",
  96: "#56b6c2",
  97: "#ffffff",
};

export interface Span {
  text: string;
  color?: string;
  bold?: boolean;
  underline?: boolean;
}

// 用字符串拼正则：`no-control-regex` 不允许字面量里出现 ESC
const ESC = String.fromCharCode(27);
const SGR = new RegExp(`${ESC}\\[([0-9;]*)m`);
/** 其它转义（清行、隐藏光标之类）：终端里才有意义，界面上直接丢掉。 */
const OTHER = new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]`, "g");

/** 把一行带颜色的输出拆成若干段。没有转义时就是一段纯文本。 */
export function parseAnsi(line: string): Span[] {
  const spans: Span[] = [];
  let color: string | undefined;
  let bold = false;
  let underline = false;
  let buffer = "";

  const flush = () => {
    if (buffer !== "") {
      spans.push({ text: buffer, color, bold, underline });
      buffer = "";
    }
  };

  // 先按 SGR 切（不然 OTHER 会把颜色序列一起吃掉），再清掉文本里的其它控制序列
  const parts = line.split(SGR);
  for (let index = 0; index < parts.length; index += 1) {
    if (index % 2 === 0) {
      buffer += parts[index].replace(OTHER, "");
      continue;
    }
    flush();
    for (const code of parts[index].split(";")) {
      const value = Number(code === "" ? "0" : code);
      if (value === 0) {
        color = undefined;
        bold = false;
        underline = false;
      } else if (value === 1) {
        bold = true;
      } else if (value === 4) {
        underline = true;
      } else if (value === 22) {
        bold = false;
      } else if (value === 24) {
        underline = false;
      } else if (value === 39) {
        color = undefined;
      } else if (FG[value]) {
        color = FG[value];
      }
    }
  }

  flush();
  return spans.length > 0 ? spans : [{ text: "" }];
}
