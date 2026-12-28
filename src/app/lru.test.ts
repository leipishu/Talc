import { describe, expect, it } from "vitest";
import { touchLru, trimLru, trimLruPrefix } from "./lru";

describe("LRU 缓存淘汰", () => {
  it("touchLru 把刚访问的键移到末尾", () => {
    const map = new Map([
      ["a", 1],
      ["b", 2],
    ]);
    touchLru(map, "a", 1);
    expect([...map.keys()]).toEqual(["b", "a"]);
  });

  it("trimLru 淘汰最旧条目，但保留指定键", () => {
    const map = new Map([
      ["a", 1],
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ]);
    trimLru(map, 2, "a");
    expect([...map.keys()]).toEqual(["a", "d"]);
  });

  it("trimLruPrefix 只按前缀计数并淘汰", () => {
    const map = new Map([
      ["blog:a", 1],
      ["blog:b", 2],
      ["blog:c", 3],
      ["notes:x", 4],
    ]);
    trimLruPrefix(map, "blog:", 2, "blog:a");
    expect([...map.keys()]).toEqual(["blog:a", "blog:c", "notes:x"]);
  });
});
