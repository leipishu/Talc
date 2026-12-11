import { Show, createEffect, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import { showToast } from "../../app/store";
import {
  devCommand,
  devLog,
  devRunTask,
  devStatus,
  siteScripts,
  type DevCommand,
  type DevStatus,
  type JobEvent,
  type SiteScript,
} from "../../ipc";
import { Segmented } from "../kit/core/Segmented";
import { DevScripts } from "./DevScripts";
import { ServerActions, ServerRows } from "./DevServer";
import { DevTerminal } from "./DevTerminal";

/** 小节标题：比正文重一点，但不需要一条分割线。 */
const SECTION = { margin: "14px 10px 4px", "font-size": "12px" } as const;
const SECTION_ROW = {
  display: "flex",
  "align-items": "center",
  gap: "8px",
  margin: "14px 8px 6px",
} as const;
/** 输出区贴着面板边缘，留一点呼吸就够。 */
const OUTPUT = { padding: "0 8px 8px" } as const;

/** 服务器状态与日志刷新节奏：挂载时订阅，卸载时退订。
 *
 *  少一个 onCleanup，切走再切回来就会多一个监听器，日志与状态都会开始"跳帧"。 */
function useDevState(root: () => string) {
  const [status, setStatus] = createSignal<DevStatus | null>(null);
  const [tick, setTick] = createSignal(0);

  onMount(() => {
    void devStatus(root())
      .then(setStatus)
      .catch(() => setStatus(null));
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    let off: (() => void) | undefined;
    void listen<DevStatus>("dev://status", (event) => setStatus(event.payload)).then((un) => {
      off = un;
    });
    onCleanup(() => {
      clearInterval(timer);
      off?.();
    });
  });

  return { status, setStatus, tick };
}

/** 一次性命令：跑一条、收输出、可取消。
 *
 *  与主题安装共用 `talc-job`：输出按批推（`line`），一次只跑一条——
 *  两条命令同时往一个终端里写，谁也看不懂。 */
function useTask(root: () => string, onFinish: () => void) {
  const [job, setJob] = createSignal<JobEvent | null>(null);
  const [lines, setLines] = createSignal<string[]>([]);
  // 最后跑的那条命令：终端头部一直显示它，跑完之后也知道刚才看的是什么
  const [label, setLabel] = createSignal("");

  onMount(() => {
    let off: (() => void) | undefined;
    void listen<JobEvent>("site://task", (event) => {
      const next = event.payload;
      setJob(next);
      const batch = next.line;
      if (batch) {
        // 只留最后 400 行：`npm install` 能吐上千行，留着也没人往上翻
        setLines((prev) => [...prev, ...batch.split("\n")].slice(-400));
      }
    }).then((un) => {
      off = un;
    });
    onCleanup(() => off?.());
  });

  // 跑完就重取一次状态：装完依赖 `needs_install` 会变成 false，
  // 顶部的「启动」要当场解禁，而不是等用户切走再切回来。
  createEffect(() => {
    const state = job()?.state;
    if (state !== "done" && state !== "failed") return;
    if (state === "done") showToast(t("dev.taskDone"));
    else showToast(t("dev.taskFailed"));
    onFinish();
  });

  const run = async (script: SiteScript): Promise<void> => {
    setLines([]);
    setLabel(script.display);
    setJob(null);
    try {
      const result = await devRunTask(root(), script.id);
      if (!result.applied) {
        showToast(t(result.reason === "no_tool" ? "dev.installNoTool" : "dev.taskFailed"));
        return;
      }
      setJob({
        id: result.job ?? 0,
        state: "running",
        percent: null,
        message: null,
        detail: null,
        line: null,
      });
    } catch {
      showToast(t("dev.taskFailed"));
    }
  };

  return {
    job,
    label,
    lines,
    busy: () => job()?.state === "running",
    run,
    clear: () => setLines([]),
  };
}

/** 启动前的两条提醒：工具不在 PATH 里、依赖还没装。
 *
 *  两条都是"按了也白按"的情形，所以写在按钮正下方，而不是等失败了再说。 */
function DevHints(props: { command: DevCommand | null | undefined }) {
  const missing = () => {
    const item = props.command;
    return item && !item.available ? item.tool : null;
  };

  return (
    <>
      <Show when={missing()}>
        {(tool) => <p class="art-hint">{t("dev.missing", { tool: tool() })}</p>}
      </Show>
      <Show when={props.command?.needs_install}>
        <p class="art-hint">{t("dev.needsInstall")}</p>
      </Show>
    </>
  );
}

/** 输出区：服务器日志与一次性任务的输出共用一块终端，用分段控件切换。
 *
 *  两路分开而不是混在一起：服务器是长期在跑的东西，任务是"跑完就结束"，
 *  混着写会让人分不清哪行是刚跑的那条命令打的。 */
function DevOutput(props: {
  tab: () => "server" | "task";
  onTab: (next: "server" | "task") => void;
  server: { prompt: string; lines: () => string[] };
  task: { prompt: string; lines: () => string[]; onClear: () => void };
}) {
  return (
    <>
      <div style={SECTION_ROW}>
        <p class="wcard__title" style={{ margin: "0" }}>
          {t("dev.output")}
        </p>
        <Segmented
          value={props.tab()}
          label={t("dev.output")}
          options={[
            { id: "server", label: t("dev.server") },
            { id: "task", label: t("dev.task") },
          ]}
          onPick={(id) => props.onTab(id as "server" | "task")}
        />
      </div>
      <div style={OUTPUT}>
        <Show
          when={props.tab() === "server"}
          fallback={
            <DevTerminal
              prompt={props.task.prompt}
              lines={props.task.lines}
              empty={t("dev.taskEmpty")}
              onClear={props.task.onClear}
            />
          }
        >
          <DevTerminal
            prompt={props.server.prompt}
            lines={props.server.lines}
            empty={t("dev.logEmpty")}
          />
        </Show>
      </div>
    </>
  );
}

/** 预览页签里的服务器面板：状态、动作、命令清单、终端输出。
 *
 *  画面在「预览」标签里，不嵌在这里——两件事分开，各占一屏。 */
export function DevPanel(props: { root: string }) {
  const { status, setStatus, tick } = useDevState(() => props.root);
  const task = useTask(
    () => props.root,
    () => {
      void reloadCommand();
      void reloadScripts();
    },
  );
  const [tab, setTab] = createSignal<"server" | "task">("server");
  const [command, { refetch: reloadCommand }] = createResource(
    () => props.root,
    (path) => devCommand(path),
  );
  const [scripts, { refetch: reloadScripts }] = createResource(
    () => props.root,
    (path) => siteScripts(path),
  );
  // 只在看服务器那一路时轮询日志：切到「任务」就别再问了
  const [log] = createResource(
    () => (tab() === "server" ? ([props.root, tick()] as const) : null),
    ([path]) => devLog(path),
  );

  // 服务器起来就切回「服务器」那一路：刚点完「启动」的人想看的是它自己的输出
  createEffect(() => {
    const state = status()?.state;
    if (state === "starting" || state === "running") setTab("server");
  });

  return (
    <>
      <ServerRows status={status()} command={command()} />
      <ServerActions root={props.root} status={status} command={command} onStatus={setStatus} />
      <DevHints command={command()} />
      <Show when={scripts()?.length}>
        <p class="wcard__title" style={SECTION}>
          {t("dev.scripts")}
        </p>
        <div style={OUTPUT}>
          <DevScripts
            scripts={scripts() ?? []}
            busy={task.busy()}
            onRun={(item) => {
              setTab("task");
              void task.run(item);
            }}
          />
        </div>
      </Show>
      <DevOutput
        tab={tab}
        onTab={setTab}
        server={{ prompt: command()?.display ?? "", lines: () => log() ?? [] }}
        task={{
          prompt: task.busy() ? `${task.label()} · ${t("dev.taskRunning")}` : task.label(),
          lines: task.lines,
          onClear: task.clear,
        }}
      />
    </>
  );
}
