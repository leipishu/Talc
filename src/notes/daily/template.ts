/** 日期格式与模板变量。
 *
 *  纯字符串处理：不读盘、不依赖编辑器，模板插入与"从模板新建"共用同一套
 *  替换规则，两处不会各写一遍导致变量支持不一致。
 *
 *  变量集合对齐 RFC-0007 §4.8：`{{title}}` `{{date}}` `{{time}}`
 *  `{{date:FORMAT}}` `{{yesterday}}` `{{tomorrow}}`。 */

export interface TemplateContext {
  /** 笔记标题（文件名去掉扩展名） */
  title: string;
  /** 变量取值的基准时间 */
  date: Date;
}

const TOKENS = /YYYY|YY|MM|M|DD|D|HH|H|mm|m|ss|s/g;

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

/** 只认常用 token，其余字符原样保留——`YYYY年MM月DD日` 这种写法要能直接用。 */
export function formatDate(date: Date, pattern: string): string {
  return pattern.replace(TOKENS, (token) => {
    switch (token) {
      case "YYYY":
        return String(date.getFullYear());
      case "YY":
        return pad(date.getFullYear() % 100, 2);
      case "MM":
        return pad(date.getMonth() + 1, 2);
      case "M":
        return String(date.getMonth() + 1);
      case "DD":
        return pad(date.getDate(), 2);
      case "D":
        return String(date.getDate());
      case "HH":
        return pad(date.getHours(), 2);
      case "H":
        return String(date.getHours());
      case "mm":
        return pad(date.getMinutes(), 2);
      case "m":
        return String(date.getMinutes());
      case "ss":
        return pad(date.getSeconds(), 2);
      default:
        return String(date.getSeconds());
    }
  });
}

/** 相对天数偏移。用本地时间构造，跨月、跨年、夏令时都交给 Date 处理。 */
export function offsetDate(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/** `YYYY-MM-DD`：日记文件名与 `{{date}}` 的默认口径。 */
export function isoDate(date: Date): string {
  return formatDate(date, "YYYY-MM-DD");
}

const VARIABLE = /\{\{\s*(?:date:([^{}]+)|(title|date|time|yesterday|tomorrow))\s*\}\}/g;

export function renderTemplate(text: string, ctx: TemplateContext): string {
  return text.replace(VARIABLE, (_match, pattern: string | undefined, name?: string) => {
    if (pattern !== undefined) return formatDate(ctx.date, pattern.trim());
    switch (name) {
      case "title":
        return ctx.title;
      case "date":
        return isoDate(ctx.date);
      case "time":
        return formatDate(ctx.date, "HH:mm");
      case "yesterday":
        return isoDate(offsetDate(ctx.date, -1));
      case "tomorrow":
        return isoDate(offsetDate(ctx.date, 1));
      default:
        return "";
    }
  });
}
