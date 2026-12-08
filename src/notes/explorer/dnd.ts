/** 文件树内部拖放用的私有 MIME。
 *
 *  树内移动与"拖进窗格"走的是同一次拖拽，所以两处必须认同一个类型：
 *  dragover 阶段拿不到 dataTransfer 的内容（浏览器安全限制），只能看类型，
 *  所以靠这个自定义 MIME 把"这是从我们自己的树上拖出来的"和外面拖进来的
 *  文字/文件区分开。
 */
export const PATH_MIME = "application/x-talc-path";
