# ADR-0002 · Markdown 渲染与 HTML 安全

- 状态：接受
- 日期：2026-11-30

## 背景

预览要渲染仓库里的任意 Markdown。一旦允许原始 HTML 通过，就等于把 XSS 面开进应用：
`<script>`、`onerror=`、`javascript:` 链接都可以从一篇"文章"里执行。

## 决策

1. **第一阶段禁用原始 HTML**（`markdown-it` 的 `html: false`）。内嵌 HTML 语法会被
   转义显示，而不是执行。
2. **最终实现把渲染放到 Rust**，输出前用标签白名单过滤：允许 `kbd / mark / sup / sub /
details / summary / img / br`，剥离全部 `on*` 属性与 `javascript:` URL，移除
   `script / iframe / object / style / link`。
3. **预览永远在无脚本上下文里**。桌面端用独立 webview 承载预览并关闭脚本执行；网页
   原型阶段用独立容器 + 严格 CSP。
4. 预览内的链接一律交给系统浏览器打开，不在应用内导航。

## 后果

- 第一阶段内嵌 HTML 不生效，属于有意降级，需要在设置里如实说明。
- 白名单需要随博客生态演进（Hugo shortcode、MDX 组件占位），因此单独放在
  `talc-md` crate 的 `sanitize` 模块，便于加测试。
