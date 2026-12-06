/** 会话存储按职责拆成三块，这里只做汇总，调用方仍然从 `modes/store` 取一切。
 *  - state：信号、持久化、当前标签投影
 *  - tabs：打开 / 切换 / 关闭标签
 *  - close：批量关闭（右键菜单的"关闭其他 / 关闭右侧"）
 *  - view：CodeMirror 视图注册与文档写入
 */
export * from "./state";
export * from "./tabs";
export * from "./close";
export * from "./view";
