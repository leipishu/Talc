import { render } from "solid-js/web";
import { invoke } from "@tauri-apps/api/core";
import { App } from "./app/App";
import { markRevealed } from "./app/boot";
import { firstScreen } from "./app/firstScreen";
import { REVEALED_EVENT } from "./app/preload";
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

const root = document.getElementById("root");
if (root) render(() => <App />, root);

mark("app:render");
measure("app:first-render", "app:boot");

/** 首屏到货、并且画进 DOM 之后才让窗口露面：用户看到的第一眼就是排好版的界面，
 *  中间没有白底、没有加载器，也没有「先空壳、再弹卡片」的跳变。
 *
 *  不能用 requestAnimationFrame 等「下一帧」——窗口隐藏时 WebView2 会节流
 *  甚至完全停掉帧回调，那等于把露面时间拖到兜底定时器上。这里让出一次宏任务：
 *  Solid 的更新是同步的，`Async` 到货后 DOM 在同一轮微任务里就位。 */
let revealed = false;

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

  // 窗口已经露面，这时再把快捷键、生命周期与覆盖层挂上去
  markRevealed();

  // 窗口已经露面，这时再把快捷键、生命周期与覆盖层挂上去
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
