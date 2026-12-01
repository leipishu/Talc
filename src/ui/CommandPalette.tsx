import { For, Show, createMemo, createSignal } from "solid-js";
import { buildCommands, type Command } from "../app/commands";
import { currentMode } from "../app/modes";
import { t } from "../i18n";
import { paletteOpen, setPaletteOpen } from "../app/store";
import { IconSearch } from "./icons";

function PaletteList(props: {
  items: Command[];
  active: number;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
}) {
  return (
    <ul class="palette__list">
      <For each={props.items}>
        {(command, index) => (
          <li
            classList={{ "is-on": index() === props.active }}
            onMouseEnter={() => props.onHover(index())}
            onClick={() => props.onPick(index())}
          >
            <span>{command.label}</span>
            <Show when={command.hint}>{(hint) => <kbd>{hint()}</kbd>}</Show>
          </li>
        )}
      </For>
      <Show when={props.items.length === 0}>
        <li class="palette__empty">{t("palette.empty")}</li>
      </Show>
    </ul>
  );
}

export function CommandPalette() {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);

  const results = createMemo(() => {
    const q = query().trim().toLowerCase();
    const all = buildCommands(currentMode());
    return q ? all.filter((command) => command.label.toLowerCase().includes(q)) : all;
  });

  const close = () => setPaletteOpen(false);

  const run = (index: number) => {
    const command = results()[index];
    close();
    if (command) command.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const count = Math.max(1, results().length);
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((active() + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((active() - 1 + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(active());
    }
  };

  return (
    <Show when={paletteOpen()}>
      <div class="palette" onClick={(event) => event.target === event.currentTarget && close()}>
        <div class="palette__box" role="dialog" aria-label="命令面板">
          <div class="palette__input">
            <IconSearch size={14} />
            <input
              autofocus
              placeholder={t("palette.placeholder")}
              value={query()}
              spellcheck={false}
              onInput={(event) => {
                setQuery(event.currentTarget.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <PaletteList items={results()} active={active()} onHover={setActive} onPick={run} />
        </div>
      </div>
    </Show>
  );
}
