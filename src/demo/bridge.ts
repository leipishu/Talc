import type { CommandHandler } from "./types";
import { str, num } from "./types";
import { vfsHandlers } from "./vfsMock";
import { siteHandlers } from "./siteConsoleMock";
import { gitHandlers } from "./gitMock";
import { coversHandlers } from "./coversMock";
import { exportHandlers } from "./exportMock";
import { convertMockFileSrc } from "./assets";
import {
  emitDemoEvent,
  registerEventListener,
  runCallback,
  transformCallback,
  unregisterCallback,
  unregisterEventListener,
} from "./events";
import { BLOG_ROOT, SIMPLE_ROOT, joinPath } from "./paths";
import { openDemoWorkspace } from "./openDemo";
import { listDemoSnapshots, readDemoSnapshot } from "./snapshots";
import { markDesktopBridge } from "../ipc/desktop";

const HANDLERS: Record<string, CommandHandler> = {
  ...vfsHandlers,
  ...siteHandlers,
  ...gitHandlers,
  ...coversHandlers,
  ...exportHandlers,
  open_external: (args) => {
    const url = str(args.url);
    const target =
      url.startsWith("http://127.0.0.1:1313") || url.startsWith("http://localhost:1313")
        ? `${window.location.origin}${import.meta.env.BASE_URL}demo-preview/`
        : url;
    if (/^https?:\/\//i.test(target)) window.open(target, "_blank", "noopener,noreferrer");
    return null;
  },
  save_attachment_raw: () => "assets/pasted-image.png",
  file_assoc_apply: () => null,
  file_assoc_open_settings: () => null,
  notes_index_open: () => ({
    state: "ready",
    rev: 1,
    notes: 32,
    links: 128,
    root: "demo://vault",
    builtAt: Math.floor(Date.now() / 1000),
  }),
  notes_index_rebuild: () => ({
    state: "ready",
    rev: 2,
    notes: 32,
    links: 128,
    root: "demo://vault",
    builtAt: Math.floor(Date.now() / 1000),
  }),
  notes_index_close: () => null,
  notes_snapshots: (args) => listDemoSnapshots(str(args.path)),
  notes_snapshot_read: (args) => {
    const text = readDemoSnapshot(str(args.path), num(args.id));
    if (!text) throw Object.assign(new Error("missing snapshot"), { code: "snapshot.missing" });
    return text;
  },
};

let simplePickCursor = 0;
const SIMPLE_PICK_POOL = [
  joinPath(SIMPLE_ROOT, "散步笔记.md"),
  joinPath(SIMPLE_ROOT, "周末桌面整理清单.md"),
];

function dialogOpen(args: Record<string, unknown>): string | string[] | null {
  if (args.directory === true) return BLOG_ROOT;
  const picked = SIMPLE_PICK_POOL[simplePickCursor % SIMPLE_PICK_POOL.length] ?? null;
  simplePickCursor += 1;
  if (args.multiple === true && picked) return [picked];
  return picked;
}

function handlePluginCommand(
  cmd: string,
  args: Record<string, unknown>,
): { handled: true; value: unknown } | { handled: false } {
  if (cmd === "plugin:event|listen") {
    return { handled: true, value: registerEventListener(str(args.event), num(args.handler)) };
  }
  if (cmd === "plugin:event|unlisten") {
    unregisterEventListener(str(args.event), num(args.eventId));
    return { handled: true, value: null };
  }
  if (cmd === "plugin:event|emit" || cmd === "plugin:event|emit_to") {
    emitDemoEvent(str(args.event), args.payload);
    return { handled: true, value: null };
  }
  if (cmd.startsWith("plugin:dialog|")) return { handled: true, value: handleDialog(cmd, args) };
  if (
    cmd.startsWith("plugin:window|") ||
    cmd.startsWith("plugin:webview|") ||
    cmd.startsWith("plugin:app|")
  ) {
    return { handled: true, value: handleWindow(cmd) };
  }
  return { handled: false };
}

function handleDialog(cmd: string, args: Record<string, unknown>): unknown {
  if (cmd.endsWith("|open")) return dialogOpen(args);
  if (cmd.endsWith("|save")) return str(args.defaultPath, "导出文档.md");
  if (cmd.endsWith("|confirm") || cmd.endsWith("|ask")) return true;
  return null;
}

const WINDOW_FALSE_PREFIXES = ["is_maximized", "is_minimized", "is_fullscreen", "is_decorated"];
const WINDOW_TRUE_PREFIXES = ["is_focused", "is_resizable", "is_closable", "is_visible"];

function handleWindow(cmd: string): unknown {
  if (cmd.includes("get_all_windows") || cmd.includes("get_all_webviews")) return ["main"];
  if (cmd.includes("inner_position") || cmd.includes("outer_position")) return { x: 40, y: 40 };
  if (cmd.includes("inner_size") || cmd.includes("outer_size"))
    return { width: window.innerWidth, height: window.innerHeight };
  if (cmd.includes("scale_factor")) return 1;
  if (WINDOW_FALSE_PREFIXES.some((p) => cmd.includes(p))) return false;
  if (WINDOW_TRUE_PREFIXES.some((p) => cmd.includes(p))) return true;
  if (cmd.endsWith("|title") || cmd.endsWith("|theme")) return "Talc";
  return null;
}

async function mockInvoke(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  const safeArgs = args && typeof args === "object" ? args : {};
  const plugin = handlePluginCommand(cmd, safeArgs);
  if (plugin.handled) return plugin.value;
  const handler = HANDLERS[cmd];
  if (!handler) {
    console.warn(`[talc demo] 演示环境暂未实现的 IPC 命令：${cmd}`);
    return null;
  }
  return handler(safeArgs);
}

interface DemoInternals {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
  transformCallback: (cb: (payload: unknown) => void, once?: boolean) => number;
  unregisterCallback: (id: number) => void;
  runCallback: (id: number, payload: unknown) => void;
  convertFileSrc: (path: string, protocol?: string) => string;
  metadata: Record<string, unknown>;
}

export function installMockTauriInternals(): void {
  const target = window as unknown as Record<string, unknown>;
  if (target.__TAURI_INTERNALS__) return;

  const internals: DemoInternals = {
    invoke: mockInvoke,
    transformCallback: (cb, once) => transformCallback(cb, once),
    unregisterCallback,
    runCallback,
    convertFileSrc: convertMockFileSrc,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main", windowLabel: "main" },
    },
  };
  target.__TAURI_INTERNALS__ = internals;
  target.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (event: string, eventId: number) => unregisterEventListener(event, eventId),
  };
  markDesktopBridge();

  window.addEventListener("message", (event) => {
    const data = event.data as { type?: unknown; mode?: unknown; theme?: unknown } | null;
    if (!data || typeof data !== "object") return;
    if (
      data.type === "talc-demo-mode" &&
      (data.mode === "blog" || data.mode === "notes" || data.mode === "simple")
    ) {
      void openDemoWorkspace(data.mode).then(() => notifyParentReady());
    }
    if (data.type === "talc-demo-theme" && (data.theme === "light" || data.theme === "dark")) {
      void import("../app/settings").then((mod) =>
        mod.setThemeMode(data.theme as "light" | "dark"),
      );
    }
  });
}

export function notifyParentReady(mode?: string): void {
  if (window.parent === window) return;
  const current = new URLSearchParams(window.location.search).get("demo") ?? mode ?? "blog";
  window.parent.postMessage({ type: "talc-demo-ready", mode: current }, window.location.origin);
}
