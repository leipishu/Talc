import { Show, type JSX } from "solid-js";
import { Button } from "../kit/core/Button";
import { Field } from "../kit/core/Field";
import { Input } from "../kit/core/Input";

/** 设置页的行与控件。分类布局留在这里，控件本体全部来自 ui/kit。
 *  这样设置页和笔记弹窗用的是同一套按钮与输入框，不再各长一套。 */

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
    <Field label={props.label} hint={props.hint}>
      {props.children}
    </Field>
  );
}

export function Empty(props: {
  title: string;
  body: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div class="empty-state empty-state--panel">
      <h3>{props.title}</h3>
      <p>{props.body}</p>
      <Show when={props.action}>
        {(action) => (
          <Button size="sm" onClick={() => action().run()}>
            {action().label}
          </Button>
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
      <Input
        class="sheet__input"
        value={props.value}
        placeholder={props.placeholder}
        // 失焦/回车才写回：每敲一个字都落一次 localStorage 没有意义
        onChange={props.onCommit}
      />
    </Row>
  );
}
