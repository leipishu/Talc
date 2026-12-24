#!/usr/bin/env node
// 以 `/demo-app/` 子路径启动 Talc 浏览器演示开发服务器，供 VitePress 官网的
// `/demo` 与首页内嵌 Demo 区块通过同源代理（`vite.server.proxy`）直接 iframe 嵌入。
//
//   node tools/demo-dev.mjs            # 默认 127.0.0.1:5183，base=/demo-app/

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.TALC_DEMO_PORT || 5183);
const base = process.env.TALC_DEMO_BASE || "/demo-app/";

const child = spawn(
  process.execPath,
  [
    join(root, "node_modules/vite/bin/vite.js"),
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--strictPort",
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, TALC_DEMO_BASE: base },
  },
);

child.on("exit", (code) => process.exit(code ?? 0));
