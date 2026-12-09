import { MODES } from "../../app/modes/registry";
import { paneTab, paneView, patch, setTabView } from "../../app/modes/store";
import type { LeafId, ModeId } from "../../app/modes/types";
import { t } from "../../i18n";
import { ViewPicker } from "./ViewPicker";

/** 一栏自己的视图切换。只在分屏时出现：单栏时顶栏那组改的就是这一栏，
 *  同一个开关摆两处只会让人犹豫按哪个。 */
export function PaneView(props: { mode: ModeId; leafId: LeafId }) {
  return (
    <ViewPicker
      value={paneView(props.mode, props.leafId)}
      options={MODES[props.mode].views.map((view) => ({ id: view, label: t(`mode.${view}`) }))}
      onPick={(view) => {
        const tabId = paneTab(props.mode, props.leafId);
        // 空窗格没有标签可改：落在会话默认值上，下一篇打开就是这一档
        if (tabId) setTabView(props.mode, tabId, view);
        else patch(props.mode, { view });
      }}
    />
  );
}
