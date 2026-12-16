const TAURI = window.__TAURI__;
const invoke = TAURI.core.invoke;
const listen = TAURI.event.listen;

const $ = (id) => document.getElementById(id);

const el = {
  win: $("win"),
  ver: $("ver"),
  pages: Array.from(document.querySelectorAll(".page")),
  dir: $("dir"),
  browse: $("browse"),
  spaceTip: $("spaceTip"),
  optAssoc: $("optAssoc"),
  optDesktop: $("optDesktop"),
  optLaunch: $("optLaunch"),
  error: $("error"),
  bar: $("bar"),
  status: $("status"),
  log: $("log"),
  doneDir: $("doneDir"),
  reinstallLead: $("reinstallLead"),
  reinstallChoices: $("reinstallChoices"),
  reinstallHint: $("reinstallHint"),
  minBtn: $("minBtn"),
  closeBtn: $("closeBtn"),
};

const state = {
  info: null,
  existing: null,
  page: "welcome",
  reinstallChoice: "keep",
  installDir: "",
  busy: false,
};

function showError(message) {
  el.error.textContent = String(message || "发生未知错误");
  el.error.hidden = false;
}

function clearError() {
  el.error.hidden = true;
  el.error.textContent = "";
}

function show(page) {
  state.page = page;
  for (const section of el.pages) {
    section.hidden = section.dataset.page !== page;
  }
  el.win.classList.toggle("side", page === "welcome" || page === "finish");
  clearError();
}

function formatMb(bytes) {
  return `${(Number(bytes || 0) / 1048576).toFixed(1)} MB`;
}

function compareVersion(a, b) {
  const pa = String(a || "0")
    .split(/[.-]/)
    .map((part) => Number.parseInt(part, 10) || 0);
  const pb = String(b || "0")
    .split(/[.-]/)
    .map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function renderReinstall() {
  const existing = state.existing;
  if (!existing) return;
  const cmp = compareVersion(state.info.version, existing.version);
  const where = existing.dir ? `（${existing.dir}）` : "";
  let options;
  if (cmp === 0) {
    el.reinstallLead.textContent = `Talc ${existing.version} 已经安装了${where}。选择你想要执行的操作后点击「下一步」以继续。`;
    el.reinstallHint.textContent = "重新安装会保留你的设置、笔记与仓库";
    options = [
      { id: "reinstall", title: "重新安装", desc: "覆盖安装当前版本，保留设置、笔记与仓库" },
      { id: "uninstall", title: "卸载 Talc", desc: "从电脑上移除 Talc，笔记与仓库不会被删除" },
    ];
    state.reinstallChoice = "reinstall";
  } else if (cmp > 0) {
    el.reinstallLead.textContent = `系统中已存在版本为 ${existing.version} 的 Talc${where}。推荐先卸载当前版本后再进行安装。选择你想要执行的操作后点击「下一步」以继续。`;
    el.reinstallHint.textContent = "卸载旧版本不会删除你的笔记与仓库";
    options = [
      {
        id: "uninstall-first",
        title: "安装前卸载旧版本",
        desc: "先运行旧版本的卸载程序，再安装新版本",
      },
      { id: "keep", title: "不卸载，直接覆盖安装", desc: "直接覆盖程序文件，保留设置、笔记与仓库" },
    ];
    state.reinstallChoice = "uninstall-first";
  } else {
    el.reinstallLead.textContent = `有一个更新版本的 Talc（${existing.version}）已经安装了${where}！不推荐安装旧版本。如果你确实要安装这个旧版本，推荐先卸载当前版本。`;
    el.reinstallHint.textContent = "降级前建议先卸载较新的版本";
    options = [
      {
        id: "uninstall-first",
        title: "安装前卸载当前版本",
        desc: "先卸载较新的版本，再安装当前版本",
      },
      { id: "keep", title: "不卸载，直接覆盖安装", desc: "直接覆盖程序文件，保留设置、笔记与仓库" },
    ];
    state.reinstallChoice = "uninstall-first";
  }
  el.reinstallChoices.textContent = "";
  for (const option of options) {
    const label = document.createElement("label");
    label.className = "choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "reinstall";
    input.value = option.id;
    input.checked = option.id === state.reinstallChoice;
    input.addEventListener("change", () => {
      state.reinstallChoice = option.id;
    });
    const radio = document.createElement("span");
    radio.className = "radio";
    const text = document.createElement("span");
    text.className = "opt__text";
    const title = document.createElement("b");
    title.textContent = option.title;
    const desc = document.createElement("small");
    desc.textContent = option.desc;
    text.append(title, desc);
    label.append(input, radio, text);
    el.reinstallChoices.append(label);
  }
}

function setProgress(percent, message) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  el.bar.style.width = `${value}%`;
  if (message) el.status.textContent = message;
}

function addLog(message) {
  if (!message) return;
  const items = el.log.querySelectorAll("li");
  const last = items[items.length - 1];
  if (last && last.textContent === message) return;
  if (last) last.classList.remove("is-current");
  const item = document.createElement("li");
  item.textContent = message;
  item.classList.add("is-current");
  el.log.append(item);
  while (el.log.children.length > 5) {
    el.log.firstElementChild.remove();
  }
}

async function runInstall() {
  clearError();
  const dir = el.dir.value.trim();
  if (!dir) {
    showError("请填写安装位置。");
    el.dir.focus();
    return;
  }
  state.installDir = dir;
  el.log.textContent = "";
  el.bar.style.width = "0%";
  setProgress(0, "准备中…");
  show("progress");
  try {
    if (state.reinstallChoice === "uninstall-first" && state.existing?.dir) {
      addLog("正在卸载旧版本…");
      await invoke("uninstall_previous", { dir: state.existing.dir });
      addLog("旧版本已卸载");
    }
    const report = await invoke("install", {
      dir,
      options: { desktopShortcut: false, associate: false, launch: false },
    });
    state.installDir = report.dir;
    setProgress(100, "安装完成");
    await new Promise((resolve) => setTimeout(resolve, 320));
    el.doneDir.textContent = state.installDir;
    show("assoc");
  } catch (error) {
    show("dir");
    showError(error);
  }
}

async function finishSetup() {
  if (state.busy) return;
  state.busy = true;
  clearError();
  const button = document.querySelector('[data-page="finish"] [data-action="finish"]');
  if (button) button.disabled = true;
  try {
    if (el.optDesktop.checked) {
      await invoke("create_desktop_shortcut", { dir: state.installDir });
    }
    if (el.optLaunch.checked) {
      await invoke("launch_app", { path: `${state.installDir}\\talc.exe` });
    }
    await invoke("win_close");
  } catch (error) {
    showError(error);
    state.busy = false;
    if (button) button.disabled = false;
  }
}

async function boot() {
  try {
    const info = await invoke("installer_info");
    state.info = info;
    el.ver.textContent = `v${info.version}`;
    el.dir.value = info.defaultDir;
    el.spaceTip.textContent = `需要约 ${formatMb(info.totalBytes)} 空间。`;
    if (info.installedVersion) {
      state.existing = { version: info.installedVersion, dir: info.installedDir || "" };
      renderReinstall();
    }
  } catch (error) {
    showError(`读取安装信息失败：${error}`);
  }
}

document.addEventListener("click", async (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
  if (!target) return;
  const action = target.dataset.action;
  const page = state.page;
  if (action === "close") {
    invoke("win_close");
    return;
  }
  if (action === "back") {
    if (page === "reinstall") show("welcome");
    else if (page === "dir") show(state.existing ? "reinstall" : "welcome");
    return;
  }
  if (action === "next") {
    if (page === "welcome") {
      show(state.existing ? "reinstall" : "dir");
    } else if (page === "reinstall") {
      if (state.reinstallChoice === "uninstall") {
        if (state.busy) return;
        state.busy = true;
        try {
          await invoke("uninstall_previous", { dir: state.existing.dir });
          show("uninstalled");
        } catch (error) {
          showError(error);
        } finally {
          state.busy = false;
        }
      } else {
        show("dir");
      }
    } else if (page === "assoc") {
      if (state.busy) return;
      state.busy = true;
      target.disabled = true;
      try {
        if (el.optAssoc.checked) {
          await invoke("apply_association", { dir: state.installDir });
        }
        show("finish");
      } catch (error) {
        showError(error);
      } finally {
        state.busy = false;
        target.disabled = false;
      }
    }
    return;
  }
  if (action === "install") {
    if (state.busy) return;
    await runInstall();
    return;
  }
  if (action === "finish") {
    await finishSetup();
  }
});

el.browse.addEventListener("click", async () => {
  if (state.busy) return;
  try {
    const picked = await invoke("pick_folder", { current: el.dir.value });
    if (picked) el.dir.value = picked;
  } catch (error) {
    showError(`选择文件夹失败：${error}`);
  }
});

el.dir.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !state.busy) {
    runInstall();
  }
});

el.minBtn.addEventListener("click", () => {
  invoke("win_minimize");
});

el.closeBtn.addEventListener("click", () => {
  invoke("win_close");
});

listen("install-progress", (event) => {
  const payload = event.payload || {};
  setProgress(payload.percent, payload.message);
  addLog(payload.message);
}).catch(() => {});

boot();
