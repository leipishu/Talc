import { For } from "solid-js";
import { t } from "../../i18n";
import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";
import { Backlinks } from "../Backlinks";
import { Outline } from "../Outline";
import { PropsPanel } from "../PropsPanel";
import { IconChevron } from "../icons";

const TABS = [
  { id: "links", label: t("aside.links"), View: Backlinks },
  { id: "outline", label: t("aside.outline"), View: Outline },
  { id: "props", label: t("aside.props"), View: PropsPanel },
];

export function Aside() {
  const ctx = useMode();
  const active = () => TABS.find((tab) => tab.id === ctx.session.aside) ?? TABS[0];

  return (
    <aside class="aside">
      <div class="aside__tabs">
        <For each={TABS}>
          {(tab) => (
            <button
              classList={{ "is-on": active().id === tab.id }}
              onClick={() => ctx.patch({ aside: tab.id })}
            >
              {tab.label}
            </button>
          )}
        </For>
        <button
          class="icon-btn"
          title={t("aside.collapse")}
          onClick={() => ctx.patch({ asideOpen: false })}
        >
          <IconChevron size={11} />
        </button>
      </div>
      <div class="aside__body">
        <Dynamic component={active().View} />
      </div>
    </aside>
  );
}
