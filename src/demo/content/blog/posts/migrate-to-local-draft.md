---
title: 把十年的文档搬回本地：一次为期三周的实验（草稿）
date: 2026-12-16T11:00:00+08:00
draft: true
author: 特邀撰稿人
description: 导出、清洗、重建链接结构的三周记录，尚未整理完命令脚本说明。
tags: ["写作", "工具", "建筑速写"]
---

## 实验目标

把散在三个平台上的 640 篇文档完整迁回本地 Markdown 仓库，不丢图片、不丢创建日期、不丢内链关系。这篇记录迁移脚本与踩到的坑。

## 第一周：先导出，别急着洗

第一周只做一件事：把每个平台能导出的原始格式全部落地，按「平台 / 导出日期」分目录冷冻保存，**绝不在原始导出件上原地修改**。这样后面任何清洗脚本写错了，都能推倒重来。

批量把网页 HTML 转成 Markdown 的粗略思路：

```python
from pathlib import Path
from markdownify import markdownify

for html_file in Path("exports/notion").rglob("*.html"):
    md = markdownify(html_file.read_text(encoding="utf-8"))
    out = Path("vault/inbox") / (html_file.stem + ".md")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(md, encoding="utf-8")
```

## 第二周：重建文件名与双链

最大的麻烦是重名：光叫「周会纪要」的文件就有 47 个。解决办法是优先使用原创建日期做前缀，同时保留平台 ID 到文件名映射表，以便回头修复旧链接。

- [x] 建立平台 ID → 本地路径映射 JSON
- [ ] 处理 23 组同名文件的合并与拆分
- [ ] 把图片 URL 批量下载进本地附件目录

> 迁移这件事最忌讳追求完美顺序：先把全部文件变成能全文搜索的 `.md`，再慢慢修格式，比一篇一篇精修快十倍。

参考了[纯文本写作实验](plain-text-decade.md)里的目录与元数据约定，本轮只保留 `title` 和 `date` 两个必填字段。
