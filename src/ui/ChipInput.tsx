import { For, createSignal } from "solid-js";
import { IconX } from "./icons";
import { isImeKey } from "../app/ime";

export function ChipInput(props: {
  values: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = createSignal("");

  const commit = () => {
    const value = draft().trim();
    if (value && !props.values.includes(value)) props.onChange([...props.values, value]);
    setDraft("");
  };

  return (
    <div class="chips">
      <For each={props.values}>
        {(value) => (
          <span class="chip">
            {value}
            <button
              class="chip__x"
              aria-label={`移除 ${value}`}
              onClick={() => props.onChange(props.values.filter((item) => item !== value))}
            >
              <IconX size={8} />
            </button>
          </span>
        )}
      </For>
      <input
        class="chip-add"
        value={draft()}
        placeholder={props.placeholder}
        onInput={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (isImeKey(event)) return;
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
      />
    </div>
  );
}
