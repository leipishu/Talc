import { render } from "solid-js/web";
import { invoke } from "@tauri-apps/api/core";
import { App } from "./app/App";
import { isDesktop } from "./ipc";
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

/** 界面画完之后才让窗口露面：用户看到的第一眼就是排好版的界面，
 *  中间没有白底、没有加载器。
 *
 *  不能用 requestAnimationFrame 等「下一帧」——窗口隐藏时 WebView2 会节流
 *  甚至完全停掉帧回调，那等于把露面时间拖到兜底定时器上。Solid 的 render
 *  是同步的，调用返回时 DOM 已经就位，这里直接让出一次宏任务即可。 */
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
}

window.setTimeout(reveal, 0);
// 双保险：渲染进程被别的任务占住时，宏任务也可能延后，但不会像 rAF 那样停摆
requestAnimationFrame(reveal);
