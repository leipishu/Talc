import { Show, createSignal, type JSX } from "solid-js";
import { IconChevronDown } from "../icons";

const STORAGE_KEY = "talc.git.sections";

function loadCollapsed(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

const collapsed = loadCollapsed();

function remember(id: string, closed: boolean): void {
  if (closed) collapsed[id] = true;
  else delete collapsed[id];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(collapsed));
  } catch {
    // 存储不可用时只在本次会话生效
  }
}

/** 可折叠分组：标题 + 计数 + 右侧动作区，折叠状态按 id 记在 localStorage。 */
export function Section(props: {
  id: string;
  title: string;
  count?: number;
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  const [closed, setClosed] = createSignal(collapsed[props.id] === true);

  const toggle = () => {
    const next = !closed();
    setClosed(next);
    remember(props.id, next);
  };

  return (
    <section class="gsec" data-section={props.id}>
      <div class="gsec__head">
        <button type="button" class="gsec__toggle" aria-expanded={!closed()} onClick={toggle}>
          <span class="gsec__chevron" classList={{ "is-closed": closed() }}>
            <IconChevronDown size={12} />
          </span>
          <span class="gsec__title">{props.title}</span>
          <Show when={(props.count ?? 0) > 0}>
            <span class="gsec__count">{props.count}</span>
          </Show>
        </button>
        <Show when={props.actions}>
          <span class="gsec__actions">{props.actions}</span>
        </Show>
      </div>
      <Show when={!closed()}>
        <div class="gsec__body">{props.children}</div>
      </Show>
    </section>
  );
}
