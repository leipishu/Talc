import { defineConfig } from "vitest/config";

/** 单测分两个 project：
 *
 *  - `unit`：默认 node 环境，覆盖纯逻辑与带手写替身的模块，跑得快；
 *  - `dom`：`*.dom.test.ts` 走 happy-dom，覆盖 CodeMirror 视图生命周期、
 *    状态切换/补读/销毁这类必须真实 DOM 的集成路径。
 *
 *  环境与包含范围都写死在这里，`pnpm test` 不依赖任何命令行参数。 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.dom.test.ts"],
        },
      },
      {
        // happy-dom 里要用 Solid 的客户端构建（默认会解析到 server 构建，
        // 一碰 createResource 就报 "non-hydrating context"）
        resolve: {
          conditions: ["browser"],
          // 单测环境会解析到 Solid 的 server 构建（createResource 直接抛错），
          // 显式指向浏览器构建，组件/响应式模块才能在 happy-dom 里运行。
          alias: [
            { find: /^solid-js$/, replacement: "solid-js/dist/solid.js" },
            { find: /^solid-js\/store$/, replacement: "solid-js/store/dist/store.js" },
            { find: /^solid-js\/web$/, replacement: "solid-js/web/dist/web.js" },
          ],
        },
        test: {
          name: "dom",
          environment: "happy-dom",
          include: ["src/**/*.dom.test.ts"],
        },
      },
    ],
  },
});
