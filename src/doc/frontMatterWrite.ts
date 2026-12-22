/** 主编辑区对 front-matter 的保护（见 `editor/frontMatterGuard.ts`）只拦手改；
 *  属性面板、外部重载、快照恢复这类程序化整篇写入本来就要改元数据，得能穿过去。
 *
 *  通行证就打在事务的 userEvent 上——一个字符串常量，谁都能引用，
 *  app 层不必为了打个标记把 CodeMirror 拉进启动包。
 *  前缀保留 `input.type`：属性面板的写入仍按"输入"语义进撤销栈、参与合并。 */
export const FRONT_MATTER_WRITE = "input.type.frontmatter";
