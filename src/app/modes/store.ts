/** 会话存储按职责拆成三块，这里只做汇总，调用方仍然从 `modes/store` 取一切。
 *  - state：信号、持久化、当前标签投影
 *  - tabs：打开 / 切换 / 关闭标签
 *  - split：分屏（副栏怎么出现、朝哪边、关掉之后怎么收回）
 *  - close：批量关闭（右键菜单的"关闭其他 / 关闭右侧"）
 *  - root：换根（换文件夹时清空标签与布局）
 *  - view：CodeMirror 视图注册与文档写入
 */
export * from "./state";
export * from "./tabs";
export * from "./patchTab";
export * from "./split";
export * from "./close";
export * from "./root";
export * from "./view";
