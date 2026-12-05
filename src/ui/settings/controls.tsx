import { For, Show, type JSX } from "solid-js";

/** 设置页的行与控件。所有分类共用，避免每个 section 复制一遍 label/control 布局。 */
export function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="sheet__section">
      <h3>{props.title}</h3>
      <div class="sheet__rows">{props.children}</div>
    </section>
  );
}

export function Row(props: { label: string; hint?: string; children: JSX.Element }) {
  return (
    <div class="sheet__row">
      <div class="sheet__label">
        <span>{props.label}</span>
        {props.hint ? <em>{props.hint}</em> : null}
      </div>
      <div class="sheet__control">{props.children}</div>
    </div>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  options: { id: T; label: string }[];
  onPick: (id: T) => void;
}) {
  return (
    <div class="seg">
      <For each={props.options}>
        {(option) => (
          <button
            class="seg__item"
            classList={{ "is-on": props.value === option.id }}
            onClick={() => props.onPick(option.id)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  );
}

export function Toggle(props: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      class="switch"
      classList={{ "is-on": props.on }}
      role="switch"
      aria-checked={props.on}
      onClick={() => props.onChange(!props.on)}
    />
  );
}

export function Empty(props: {
  title: string;
  body: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div class="settings__empty">
      <h3>{props.title}</h3>
      <p>{props.body}</p>
      <Show when={props.action}>
        {(action) => (
          <button class="btn btn--tiny" onClick={() => action().run()}>
            {action().label}
          </button>
        )}
      </Show>
    </div>
  );
}

export function TextRow(props: {
  label: string;
  hint?: string;
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  return (
    <Row label={props.label} hint={props.hint}>
      <input
        class="sheet__input"
        value={props.value}
        placeholder={props.placeholder ?? ""}
        spellcheck={false}
        // 失焦/回车才写回：每敲一个字都落一次 localStorage 没有意义
        onChange={(event) => props.onCommit(event.currentTarget.value)}
      />
    </Row>
  );
}
