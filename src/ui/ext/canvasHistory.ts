import type { Scene } from "../../ext/scene";

const LIMIT = 60;

/** 白板的撤销栈。存整份场景快照：一屏最多几十个图元，
 *  比记"操作增量"简单得多，也不会因为一次批量移动而错位。 */
export class SceneHistory {
  private past: Scene[] = [];
  private future: Scene[] = [];

  push(snapshot: Scene): void {
    this.past.push(snapshot);
    if (this.past.length > LIMIT) this.past.shift();
    this.future = [];
  }

  /** 手势结束时发现什么都没变：把刚压进去的快照撤掉。 */
  drop(): void {
    this.past.pop();
  }

  undo(current: Scene): Scene | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(current);
    return previous;
  }

  redo(current: Scene): Scene | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
