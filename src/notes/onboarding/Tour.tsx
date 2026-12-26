import { For, Show, createEffect, createSignal, onCleanup, onMount, untrack } from "solid-js";
import { t } from "../../i18n";
import {
  advanceTour,
  endTour,
  rememberLayout,
  restoreLayout,
  rewindTour,
  tourStep,
} from "./tourStore";
import { stepAt, stepCount, type TourStep } from "./tourSteps";
import { CARD_WIDTH, placeFor, type Placement } from "./tourPlacement";
import { Button } from "../../ui/kit/core/Button";
import { isImeKey } from "../../app/ime";

/** 高亮区：压暗用超大扩散的阴影做，洞本身透明，目标元素原样可见。 */
function Spotlight(props: { box: DOMRect }) {
  return (
    <div
      class="ntour__spot"
      style={{
        left: `${props.box.left - 6}px`,
        top: `${props.box.top - 6}px`,
        width: `${props.box.width + 12}px`,
        height: `${props.box.height + 12}px`,
      }}
    />
  );
}

function TourCard(props: {
  step: TourStep;
  at: number;
  total: number;
  place: Placement | null;
  cardRef: (element: HTMLDivElement) => void;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
}) {
  const last = (): boolean => props.at + 1 >= props.total;

  return (
    <div
      class="ntour__card"
      ref={props.cardRef}
      style={{
        left: `${props.place?.left ?? 0}px`,
        top: `${props.place?.top ?? 0}px`,
        width: `${props.place?.width ?? CARD_WIDTH}px`,
        visibility: props.place ? "visible" : "hidden",
      }}
    >
      <header class="ntour__head">
        <h2 class="ntour__title">{t(props.step.title)}</h2>
        <span
          class="ntour__count"
          aria-label={t("notes.tour.progress", { current: props.at + 1, total: props.total })}
        >
          {props.at + 1} / {props.total}
        </span>
      </header>
      <ol class="ntour__list">
        <For each={props.step.body}>{(line) => <li>{t(line)}</li>}</For>
      </ol>
      <footer class="ntour__foot">
        <button class="ntour__skip" onClick={props.onSkip}>
          {t("notes.tour.skip")}
        </button>
        <Show when={props.at > 0}>
          <Button size="sm" onClick={props.onPrev}>
            {t("notes.onboarding.back")}
          </Button>
        </Show>
        <Button size="sm" tone="accent" onClick={props.onNext}>
          {last() ? t("notes.tour.finish") : t("notes.onboarding.next")}
        </Button>
      </footer>
    </div>
  );
}

/** 键盘翻页：导览是模态的，Esc 收起，左右键前后走。 */
function useTourKeys(): void {
  createEffect(() => {
    if (tourStep() === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (isImeKey(event)) return;
      if (!["Escape", "Enter", "ArrowRight", "ArrowLeft"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "ArrowLeft") rewindTour();
      else if (event.key === "Escape") endTour();
      else advanceTour(stepCount());
    };
    window.addEventListener("keydown", onKey, true);
    onCleanup(() => window.removeEventListener("keydown", onKey, true));
  });
}

/** 当前这一步。`tourStep` 越界（能力开关在导览中途变化）时给 undefined，由调用方兜底。 */
function currentStep(): TourStep | undefined {
  const at = tourStep();
  return at === null ? undefined : stepAt(at);
}

/** 侧栏滑动时长（`--t-slide` 280ms）之上留一点余量：导览要等它停稳再量。 */
const SLIDE_SETTLE_MS = 320;

/** 高亮与卡片定位。进入一步时量一次，窗口变化时再量。 */
function useTourLayout() {
  const [spot, setSpot] = createSignal<DOMRect | null>(null);
  const [place, setPlace] = createSignal<Placement | null>(null);
  let card: HTMLDivElement | undefined;
  let shown: { at: number; step: TourStep } | null = null;
  let settle: number | undefined;

  const measure = (): void => {
    const target = currentStep();
    const element = target ? document.querySelector(`[data-tour="${target.target}"]`) : null;
    const box = element?.getBoundingClientRect() ?? null;
    setSpot(box);
    setPlace(placeFor(box, card?.offsetHeight ?? 180, window.innerWidth, window.innerHeight));
  };

  createEffect(() => {
    const at = tourStep();
    // 离开上一步：先收掉它为讲解临时打开的东西（图谱是整页，不关会盖住下一步）
    untrack(() => {
      if (shown && shown.at !== at) {
        shown.step.cleanup?.();
        shown = null;
      }
    });

    if (at === null) {
      restoreLayout();
      setSpot(null);
      setPlace(null);
      return;
    }

    // 快照只取一次；在 track 作用域里读布局会让 prepare 的写入反过来触发本效果
    untrack(rememberLayout);
    const step = stepAt(at);
    step?.prepare?.();
    shown = step ? { at, step } : null;
    // 面板展开、图谱挂载都在下一帧之后；量两次才拿到最终矩形
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (tourStep() !== null) measure();
      }),
    );
    // 侧栏开合是 280ms 的滑动（styles/motion.css）：两帧之后它还在路上，
    // 那一刻量到的是半路的位置。等它滑完再补量一次，高亮才落在栏真正的边上。
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (tourStep() !== null) measure();
    }, SLIDE_SETTLE_MS);
  });

  onMount(() => {
    const onResize = (): void => {
      if (tourStep() !== null) measure();
    };
    window.addEventListener("resize", onResize);
    onCleanup(() => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(settle);
    });
  });

  return { spot, place, setCard: (element: HTMLDivElement) => (card = element) };
}

/** 聚焦式导览：压暗整块界面，只亮出当前板块，卡片贴着它放。
 *  标题与正文全部来自帮助面板/概念卡的既有文案，见 `tourSteps.ts`。 */
export function Tour() {
  const layout = useTourLayout();
  useTourKeys();

  return (
    <Show when={currentStep()}>
      {(step) => (
        <div class="ntour" role="dialog" aria-modal="true" aria-label={t("notes.tour.label")}>
          <Show when={layout.spot()} fallback={<div class="ntour__dim" />}>
            {(box) => <Spotlight box={box()} />}
          </Show>
          <TourCard
            step={step()}
            at={tourStep() ?? 0}
            total={stepCount()}
            place={layout.place()}
            cardRef={layout.setCard}
            onNext={() => advanceTour(stepCount())}
            onPrev={rewindTour}
            onSkip={endTour}
          />
        </div>
      )}
    </Show>
  );
}
