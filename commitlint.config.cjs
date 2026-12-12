module.exports = {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-empty": [2, "never"],
    "header-max-length": [2, "always", 72],
    // Dependabot 的正文是自动生成的发布说明表格，整段就是一行（实测最长 1116 字符）。
    // 默认的 100 会让每个依赖 PR 的 commits 检查恒红，只能放宽到一个仍能挡住
    // 手写正文整段不分行的上限。
    "body-max-line-length": [2, "always", 1200],
    "subject-case": [0],
  },
};
