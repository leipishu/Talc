import { getCurrentWindow } from "@tauri-apps/api/window";
import { Show, createMemo } from "solid-js";
import { exitImmersive, immersive, immersiveNotice } from "../../app/immersive";
import { currentMode, leafIds, paneView, route, setViewAll } from "../../app/modes";
import { commonView, type ViewMode } from "../../app/modes/types";
import { settings } from "../../app/settings";
import { bridge } from "../../app/immersiveBridge";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc/desktop";
import { TalcMark } from "../brand";
import { IconFocus } from "../icons";
import { Button } from "../kit/core/Button";
import { Segmented } from "../kit/core/Segmented";
import { ModeMenu } from "./ModeMenu";

const VIEW_IDS: ViewMode[] = ["wysiwyg", "hybrid", "source"];

/** 当前模式的写作视图：共享模式读 modes store，笔记经窄桥读自己的 store。 */
function useViews() {
  const sharedViews = createMemo<ViewMode[]>(() => {
    const id = currentMode();
    if (!id || route() === "notes") return [];
    return leafIds(id).map((leaf) => paneView(id, leaf));
  });

  const notesViews = createMemo<ViewMode[]>(() => bridge()?.views() ?? []);

  const views = () => (route() === "notes" ? notesViews() : sharedViews());
  const shared = createMemo<ViewMode | null>(() => commonView(views()));
  const options = () => VIEW_IDS.map((view) => ({ id: view, label: t(`mode.${view}`) }));

  const pick = (view: ViewMode): void => {
    if (route() === "notes") {
      bridge()?.pick(view);
      return;
    }
    const id = currentMode();
    if (id) setViewAll(id, view);
  };

  return { views, shared, options, pick };
}

/** 沉浸栏整条可拖（与顶栏同一套规则），按钮与输入框除外。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 沉浸写作的顶栏：与主顶栏同一套底色、描边与控件，但只占一条更矮的横条。
 *  它在布局流里而不是悬浮在正文上，因此不会遮住标题、frontmatter 或正文。 */
function ImmersiveBar() {
  const opts = () => settings().immersive;
  const { views, shared, options, pick } = useViews();

  return (
    <Show when={!opts().keepTopBar}>
      <header class="immersive-bar" onPointerDown={startDrag}>
        <span class="brand" aria-label="Talc">
          <span class="brand__mark">
            <TalcMark size={16} />
          </span>
        </span>

        <Show when={opts().keepModeSwitch}>
          <ModeMenu />
        </Show>

        <div class="tb-right">
          <Show when={views().length > 0}>
            <Segmented
              role="tablist"
              label={t("view.all")}
              value={shared()}
              options={options()}
              onPick={pick}
            />
          </Show>
          <Show when={opts().showExitHint}>
            <Button
              size="sm"
              appearance="ghost"
              icon={<IconFocus size={13} />}
              title={t("immersive.exitHint")}
              onClick={exitImmersive}
            >
              {t("immersive.exit")}
            </Button>
          </Show>
        </div>
      </header>
    </Show>
  );
}

/** 沉浸写作的界面：可选的沉浸栏 + 进入提示。提示沿用应用 toast 的底部胶囊样式，
 *  不再压住顶部的标题与正文。 */
export function ImmersiveChrome() {
  return (
    <Show when={immersive()}>
      <ImmersiveBar />

      <Show when={immersiveNotice()}>
        <div
          class="toast is-on"
          role="status"
          style={{ display: "flex", "align-items": "center", gap: "8px" }}
        >
          <IconFocus size={13} />
          <span>{t("immersive.notice")}</span>
        </div>
      </Show>
    </Show>
  );
}
