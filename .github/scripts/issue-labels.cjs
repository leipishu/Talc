"use strict";

/**
 * issue 关闭 / 重开时的标签同步。
 *
 * 关闭：按 state_reason 打上结案标签，并清掉全部状态标签与优先级标签。
 * 重开：清掉结案标签，若已无状态标签则补上「已确认」。
 *
 * 标签名是仓库资产，必须与 leipishu/Talc 的实际标签逐字一致；改动前先跑
 * `gh label list --repo leipishu/Talc`。仓库里不存在的标签会被跳过并告警，
 * 以免 GitHub 静默创建一个灰色同名标签。
 */

/** GitHub 的关闭原因 → 结案标签。 */
const RESOLUTION_BY_REASON = {
  completed: "已完成 | done",
  not_planned: "不计划 | wontfix",
  duplicate: "重复 | duplicate",
};

/** 手工结案标签：GitHub 没有对应关闭原因，只能靠标签本身表达。 */
const MANUAL_RESOLUTION = "无效 | invalid";

/** 工作流状态标签：同一时刻最多一个。 */
const STATUS = [
  "待分类 | triage",
  "已确认 | confirmed",
  "进行中 | in progress",
  "已阻塞 | blocked",
  "待复审 | needs review",
  "已完成 | done",
];

/** 优先级标签。前缀匹配用于覆盖以后新增的档位。 */
const PRIORITY = ["高优先 | priority: high", "中优先 | priority: medium", "低优先 | priority: low"];
const PRIORITY_PREFIX = "priority:";

const REOPEN_STATUS = "已确认 | confirmed";

const RESOLUTION = [...new Set([...Object.values(RESOLUTION_BY_REASON), MANUAL_RESOLUTION])];

function isStatus(name) {
  return STATUS.includes(name);
}

function isResolution(name) {
  return RESOLUTION.includes(name);
}

function isPriority(name) {
  return PRIORITY.includes(name) || name.toLowerCase().includes(PRIORITY_PREFIX);
}

/**
 * 计算关闭后的标签变动。纯函数，便于本地验证。
 *
 * @param {string[]} current 当前标签名
 * @param {string | null | undefined} stateReason 关闭原因
 * @returns {{ target: string, remove: string[], add: string[] }}
 */
function planClosed(current, stateReason) {
  const mapped = RESOLUTION_BY_REASON[stateReason];
  // 人工先打了「无效」就尊重它：关闭原因比标签粗，标签是人做的判断。
  const target = current.includes(MANUAL_RESOLUTION)
    ? MANUAL_RESOLUTION
    : (mapped ?? RESOLUTION_BY_REASON.completed);
  return {
    target,
    // 目标标签本身不算「要清掉的状态标签」，否则会白白删了再加。
    remove: current.filter((name) => (isStatus(name) || isPriority(name)) && name !== target),
    add: current.includes(target) ? [] : [target],
  };
}

/**
 * 计算重开后的标签变动：清掉结案标签，缺状态标签时补「已确认」。
 *
 * @param {string[]} current 当前标签名
 * @returns {{ target: null, remove: string[], add: string[] }}
 */
function planReopened(current) {
  const remove = current.filter(isResolution);
  const kept = current.filter((name) => !remove.includes(name));
  return {
    target: null,
    remove,
    add: kept.some(isStatus) ? [] : [REOPEN_STATUS],
  };
}

/** 读一份最新的 issue，事件负载可能落后于实际状态。 */
async function loadIssue(github, context, core) {
  const { owner, repo } = context.repo;
  const issueNumber = context.payload.issue.number;
  try {
    const { data } = await github.rest.issues.get({ owner, repo, issue_number: issueNumber });
    return data;
  } catch (error) {
    core.warning(`读取 #${issueNumber} 失败，退回事件负载：${error.message}`);
    return context.payload.issue;
  }
}

/** 仓库现有标签名，用于挡掉拼错或已改名的标签。 */
async function loadRepoLabels(github, context) {
  const { owner, repo } = context.repo;
  const { data } = await github.rest.issues.listLabelsForRepo({ owner, repo, per_page: 100 });
  return new Set(data.map((label) => label.name));
}

function labelNames(issue) {
  return issue.labels.map((label) => (typeof label === "string" ? label : label.name));
}

async function applyPlan({ github, context, core, issueNumber, remove, add }) {
  const { owner, repo } = context.repo;
  for (const name of remove) {
    try {
      await github.rest.issues.removeLabel({ owner, repo, issue_number: issueNumber, name });
      core.info(`- ${name}`);
    } catch (error) {
      if (error.status === 404) {
        core.info(`- ${name}（本来就不在 issue 上）`);
        continue;
      }
      throw error;
    }
  }
  if (add.length > 0) {
    await github.rest.issues.addLabels({ owner, repo, issue_number: issueNumber, labels: add });
    for (const name of add) core.info(`+ ${name}`);
  }
}

async function writeSummary(core, issueNumber, action, target, remove, add) {
  const heading = action === "closed" ? `#${issueNumber} 已关闭` : `#${issueNumber} 已重开`;
  const rows = [
    [{ data: "结案标签", header: true }, target ?? "（无）"],
    [{ data: "移除", header: true }, remove.length > 0 ? remove.join("\n") : "（无）"],
    [{ data: "添加", header: true }, add.length > 0 ? add.join("\n") : "（无）"],
  ];
  await core.summary.addHeading(heading, 3).addTable(rows).write();
}

async function main({ github, context, core }) {
  const action = context.payload.action;
  if (action !== "closed" && action !== "reopened") {
    core.info(`忽略 ${action} 事件`);
    return;
  }

  const issue = await loadIssue(github, context, core);
  const current = labelNames(issue);
  const plan =
    action === "closed" ? planClosed(current, issue.state_reason) : planReopened(current);

  if (action === "closed" && !RESOLUTION_BY_REASON[issue.state_reason]) {
    core.warning(`未知关闭原因 ${issue.state_reason}，按 completed 处理`);
  }

  const existing = await loadRepoLabels(github, context);
  const missing = plan.add.filter((name) => !existing.has(name));
  for (const name of missing) core.warning(`仓库里没有标签「${name}」，跳过`);
  const add = plan.add.filter((name) => existing.has(name));

  await applyPlan({ github, context, core, issueNumber: issue.number, remove: plan.remove, add });
  await writeSummary(core, issue.number, action, plan.target, plan.remove, add);
}

module.exports = { main, planClosed, planReopened };
