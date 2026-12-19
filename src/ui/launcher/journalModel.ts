export interface ActivityPoint {
  key: string;
  words: number;
}

/** 本地时区的 YYYY-MM-DD，与写作活动存储的日键保持一致。 */
export function keyOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function shiftMonth(cursor: Date, months: number): Date {
  return new Date(cursor.getFullYear(), cursor.getMonth() + months, 1);
}

/** 月历按周一起始，前后补空位，始终是整周。 */
export function monthCells(cursor: Date): Array<Date | null> {
  const first = monthStart(cursor);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(new Date(first.getFullYear(), first.getMonth(), day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function monthWords(days: Record<string, number>, cursor: Date): number {
  const first = monthStart(cursor);
  const total = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let sum = 0;
  for (let day = 1; day <= total; day += 1) {
    sum += days[keyOf(new Date(first.getFullYear(), first.getMonth(), day))] ?? 0;
  }
  return sum;
}

export function totalWords(days: Record<string, number>): number {
  return Object.values(days).reduce((sum, count) => sum + count, 0);
}

export function activitySeries(
  days: Record<string, number>,
  end: Date,
  count: number,
): ActivityPoint[] {
  const out: ActivityPoint[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(end.getFullYear(), end.getMonth(), end.getDate() - index);
    const key = keyOf(date);
    out.push({ key, words: days[key] ?? 0 });
  }
  return out;
}

/** 连续写作天数：今天还没写时从昨天往前数，中断即止。 */
export function writingStreak(days: Record<string, number>, end: Date): number {
  let cursor = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  if ((days[keyOf(cursor)] ?? 0) <= 0) {
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  let count = 0;
  while ((days[keyOf(cursor)] ?? 0) > 0) {
    count += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  return count;
}

/** 日历格子的热度五档；阈值与旧热力图保持同一量级，但由新页面独立绘制。 */
export function levelOf(words: number): number {
  if (words <= 0) return 0;
  if (words >= 1000) return 4;
  if (words >= 500) return 3;
  if (words >= 200) return 2;
  return 1;
}
