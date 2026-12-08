/** 落点示意里的那条模拟标签条：把"哪一篇会落在这里"写出来。
 *
 *  博客的分屏预览和笔记的窗格预览共用。只画一个空虚线框的话，只能看出
 *  "这里会长出一栏"，看不出长出来的那一栏里是哪一篇——所以框里要有一条
 *  假标签条，条上写着被拖的那一篇的名字。
 *
 *  label 由调用方传：两个模式各有一份拖拽状态，这里不猜。
 */
export function DropHint(props: { label: string }) {
  return (
    <div class="drop-hint">
      <span class="drop-hint__tab">{props.label}</span>
    </div>
  );
}
