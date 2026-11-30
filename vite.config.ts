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
    sourcemap: true,
  },
});
