import type { NotesConfig } from "../store/config";

export interface SampleVault {
  dirs: string[];
  files: { path: string; text: string }[];
  start: string;
  config: Pick<NotesConfig, "dailyDir" | "dailyTemplate" | "templateDir" | "attachmentDir">;
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function zh(date: string): SampleVault {
  return {
    dirs: ["日记", "模板", "附件", "项目"],
    start: "开始这里.md",
    config: {
      dailyDir: "日记",
      dailyTemplate: "模板/日记模板.md",
      templateDir: "模板",
      attachmentDir: "附件",
    },
    files: [
      {
        path: "开始这里.md",
        text: `# 开始这里

这是你的示例笔记库。完成下面 5 件事，就摸清了 Talc 的笔记模式。

- [ ] 在下面写一句话，保存第一篇笔记。
- [ ] 用 [[索引]] 建立第一个双链。
- [ ] 打开今天的日记（左侧日历）。
- [ ] 按 Ctrl+Shift+F 搜索一次。
- [ ] 打开图谱看一眼。

写完后回到 [[索引]] 看看反向链接。
`,
      },
      {
        path: "索引.md",
        text: `# 索引

- [[开始这里]]
- [[日记/${date}]]
`,
      },
      {
        path: `日记/${date}.md`,
        text: `# ${date}

## 今天

- [ ] 写下今天最重要的一件事
`,
      },
      {
        path: "项目/示例项目.md",
        text: `# 示例项目

- 目标：把 Talc 用起来
- 参考：[[开始这里]]

`,
      },
      {
        path: "模板/日记模板.md",
        text: `# {{date}}

## 今天

- [ ] 
`,
      },
    ],
  };
}

function en(date: string): SampleVault {
  return {
    dirs: ["Daily", "Templates", "Attachments", "Projects"],
    start: "Start here.md",
    config: {
      dailyDir: "Daily",
      dailyTemplate: "Templates/Daily.md",
      templateDir: "Templates",
      attachmentDir: "Attachments",
    },
    files: [
      {
        path: "Start here.md",
        text: `# Start here

This is your sample vault. Finish these five things to learn Notes mode.

- [ ] Write a sentence below and save your first note.
- [ ] Link [[Index]] to create your first wiki link.
- [ ] Open today's daily note from the calendar.
- [ ] Press Ctrl+Shift+F and search once.
- [ ] Open the graph and take a look.

Then go back to [[Index]] and check the backlinks.
`,
      },
      {
        path: "Index.md",
        text: `# Index

- [[Start here]]
- [[Daily/${date}]]
`,
      },
      {
        path: `Daily/${date}.md`,
        text: `# ${date}

## Today

- [ ] Write down the one thing that matters most
`,
      },
      {
        path: "Projects/Sample project.md",
        text: `# Sample project

- Goal: get comfortable with Talc
- See also: [[Start here]]

`,
      },
      {
        path: "Templates/Daily.md",
        text: `# {{date}}

## Today

- [ ] 
`,
      },
    ],
  };
}

export function sampleVault(locale: string, date = today()): SampleVault {
  return locale === "en-US" ? en(date) : zh(date);
}
