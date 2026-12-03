import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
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
