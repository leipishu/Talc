import { defineConfig } from "vite";
import type { Plugin } from "vite";
import solid from "vite-plugin-solid";

/**
 * KaTeX 的 @font-face 同时挂着 woff2 / woff / ttf 三份字体，打包时三份都会进 dist，
 * 再整块嵌进 exe。WebView2（Chromium）从 36 版起就支持 woff2，另外两份永远不会被
 * 请求，只在安装包里白占 0.5MB 上下。这里在 Vite 重写 url() 之前把后两个 src 删掉，
 * 它们就不会成为构建产物。
 */
function katexWoff2Only(): Plugin {
  return {
    name: "katex-woff2-only",
    enforce: "pre",
    transform(code, id) {
      if (!/katex[\\/].*\.css$/.test(id)) return null;
      const trimmed = code.replace(
        /,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g,
        "",
      );
      return trimmed === code ? null : { code: trimmed, map: null };
    },
  };
}

const demoBase = process.env.TALC_DEMO_BASE || "/";
/** 官网内嵌演示构建（base 不是根路径）：需要针对公网冷启动优化分包。 */
const isEmbeddedDemoBuild = demoBase !== "/";

export default defineConfig({
  // 默认保持根路径（桌面版 / 常规开发）；官网内嵌构建通过 TALC_DEMO_BASE=/demo-app/ 或 --base 注入。
  base: demoBase,
  plugins: [solid(), katexWoff2Only()],
  clearScreen: false,
  server: {
    port: 5183,
    strictPort: true,
    // Rust build artefacts sit inside the project root and are locked while the
    // app runs; watching them crashes Vite with EBUSY on Windows.
    watch: {
      ignored: ["**/src-tauri/**", "**/target/**"],
    },
  },
  build: {
    target: "es2022",
    // 发布包里不需要 sourcemap：它会把 dist 撑大一倍，而 dist 会被整块嵌进 exe。
    // 需要调试时用 `pnpm dev` 或临时打开这一项。
    sourcemap: false,
    // 启动包只留外壳：编辑器、面板、markdown 渲染各自成块（见 modes/registry 与
    // preload.ts）。这里只把框架层单独拆出来，让它们跨版本命中缓存。
    rollupOptions: {
      output: {
        // 应用大量使用动态 import，会切出数百个几 KB 的碎片 chunk。桌面版从本地磁盘读取
        // 无感；官网演示走公网（跨境链路 RTT 高、丢包敏感），上百个请求会把冷启动拖到数分钟。
        // 内嵌演示构建把小于 50KB 的碎片合并进引用方，首屏请求数从 140+ 降到 70 上下。
        experimentalMinChunkSize: isEmbeddedDemoBuild ? 50_000 : undefined,
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("solid-js")) return "solid";
          if (id.includes("@tauri-apps")) return "tauri";
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
});
