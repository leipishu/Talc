import { invoke } from "@tauri-apps/api/core";
import { markRevealed } from "./app/boot";
import { isDesktop } from "./ipc/desktop";
import { mark, measure, measureFromOrigin } from "./perf/marks";
/* 样式引入顺序是契约，不要改成"谁 import 谁在前"：
 *   1. tokens  语义令牌，唯一允许写字面量的地方
 *   2. kit     组件状态契约（按下/选中/禁用/滚动条）
 *   3. panels  面板布局
 *   4. app     外壳布局
 *   5. motion  动效，必须最后（它要覆盖前面的过渡）
 * 以前 notes.css / settings.css / ext.css 由组件自己 import，层叠顺序取决于
 * 模块图——这是隐性的顺序依赖，改一个 import 就可能改掉别人的样式。
 * ext.css 里的 .ext-block 是编辑器块级 widget 的渲染骨架，必须与主样式一起到货：
 * 等扩展弹窗再注入会在编辑器建立之后改行高，CM 的高度图跟不上，点击落点就会偏。 */
import "./styles/tokens.css";
import "./styles/kit.css";
import "./styles/panels.css";
import "./styles/git.css";
import "./ui/ext/ext.css";
import "./styles/graph.css";
import "./styles/app.css";
import "./styles/export.css";
import "./styles/motion.css";

mark("app:boot");

let revealed = false;

async function bootstrap(): Promise<void> {
  // 纯浏览器环境（无原生壳）：先装内存版 Tauri 桥与示例数据，再加载读取会话的 store 模块。
  // 桌面壳里 `__TAURI_INTERNALS__` 原生已存在，isDesktop 为 true，完全走不到这里。
  if (!isDesktop) {
    const { installBrowserDemo } = await import("./demo");
    installBrowserDemo();
  }

  const [{ render }, { App }, { firstScreen }, { REVEALED_EVENT }] = await Promise.all([
    import("solid-js/web"),
    import("./app/App"),
    import("./app/firstScreen"),
    import("./app/preload"),
  ]);

  const root = document.getElementById("root");
  if (root) render(() => <App />, root);

  mark("app:render");
  measure("app:first-render", "app:boot");

  function reveal(): void {
    if (revealed) return;
    revealed = true;

    const boot = document.getElementById("boot");
    if (boot) boot.setAttribute("hidden", "");

    if (isDesktop) {
      void invoke("app_ready").catch(() => undefined);
    }

    mark("app:revealed");
    measureFromOrigin("app:reveal");
    // 预取等这个信号：窗口已经露面，再去抢带宽就不划算了
    window.dispatchEvent(new Event(REVEALED_EVENT));
    markRevealed();
  }

  // 兜底：首屏块取不回来（网络、构建产物缺失）也要让窗口出现，让用户看见错误
  const cap = window.setTimeout(reveal, 800);

  void firstScreen()
    .catch(() => undefined)
    .then(() => {
      window.clearTimeout(cap);
      window.setTimeout(reveal, 0);
    });
}

void bootstrap();
