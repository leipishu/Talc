import { render } from "solid-js/web";
import { invoke } from "@tauri-apps/api/core";
import { App } from "./app/App";
import { markRevealed } from "./app/boot";
import { firstScreen } from "./app/firstScreen";
import { isDesktop } from "./ipc/desktop";
import { mark, measure, measureFromOrigin } from "./perf/marks";
import "./styles/tokens.css";
import "./styles/panels.css";
import "./styles/app.css";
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
