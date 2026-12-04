/** 工作区 chunk 还在路上时的骨架：顶栏由外壳负责，这里只占住纸的位置，
 *  模块到货时布局不会整块跳一下。 */
export function WorkspaceFallback() {
  return (
    <div class="ws">
      <div class="stage" />
    </div>
  );
}
