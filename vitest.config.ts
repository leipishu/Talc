import { defineConfig } from "vitest/config";

/** 单测只覆盖纯逻辑：node 环境，不引 jsdom，不碰组件。
 *
 *  环境与包含范围都写死在这里，`pnpm test` 不依赖任何命令行参数；
 *  组件测试（需要 DOM）是后续单独决定的事，届时再按文件分流环境。 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
