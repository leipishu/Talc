import { For, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
  COMMANDS,
  KEY_GROUPS,
  labelOf,
  type KeyCommandDef,
} from "../../../app/keybindings/catalog";
import { comboFromEvent } from "../../../app/keybindings/format";
import {
  bindingLabel,
  conflictsOf,
  recording,
  resetAllBindings,
  resetBinding,
  setBinding,
  startRecording,
  stopRecording,
} from "../../../app/keybindings/store";
import { settings } from "../../../app/settings";
import { t, type MessageKey } from "../../../i18n";
import type { ModeId } from "../../../app/modes/types";
import { Row, Section } from "../controls";
import { Button } from "../../kit/core/Button";
import { Input } from "../../kit/core/Input";

function modeText(modes: ModeId[] | undefined): string {
  if (!modes || modes.length === 3) return "";
  return modes.map((mode) => t(`mode.${mode}` as MessageKey)).join(" / ");
}

/** 全局录制监听：挂在捕获阶段，录制期间分发器看到 recording() 会让路。
 *  Esc 取消、Backspace/Delete 清空绑定、其余组合交给 comboFromEvent 规范化。 */
function useRecorder(setError: (value: string | null) => void): void {
  onMount(() => {
    const onKey = (event: KeyboardEvent): void => {
      const id = recording();
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.key === "Escape") {
        stopRecording();
        setError(null);
        return;
      }
      const bare = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
      if (bare && (event.key === "Backspace" || event.key === "Delete")) {
        setBinding(id, null);
        stopRecording();
        setError(null);
        return;
      }
      if (["Control", "Shift", "Alt", "Meta"].includes(event.key)) return;
      const combo = comboFromEvent(event);
      if (!combo) {
        setError(t("shortcuts.invalid"));
        return;
      }
      setBinding(id, combo);
      stopRecording();
      setError(null);
    };
    window.addEventListener("keydown", onKey, true);
    onCleanup(() => {
      window.removeEventListener("keydown", onKey, true);
      // 录制中关掉设置弹窗：不能让录制状态留下来，否则全局快捷键会一直让路
      stopRecording();
    });
  });
}

function hintOf(def: KeyCommandDef, error: string | null): string | undefined {
  const parts: string[] = [];
  const modes = modeText(def.modes);
  if (modes) parts.push(modes);
  if (recording() === def.id && error) parts.push(error);
  const conflict = conflictsOf(def.id)[0];
  if (conflict) parts.push(t("shortcuts.conflict", { label: t(labelOf(conflict.id)) }));
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function CommandRow(props: { def: KeyCommandDef; error: string | null }) {
  const isRecording = () => recording() === props.def.id;
  const custom = () => Object.hasOwn(settings().keybindings, props.def.id);
  const hint = createMemo(() => hintOf(props.def, props.error));

  const pick = (): void => {
    if (isRecording()) stopRecording();
    else startRecording(props.def.id);
  };

  return (
    <Row label={t(props.def.label)} hint={hint()}>
      <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
        <span
          class="settings__path"
          style={{
            "min-width": "108px",
            "max-width": "200px",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: isRecording() ? "var(--accent)" : undefined,
          }}
        >
          {isRecording() ? t("shortcuts.recording") : bindingLabel(props.def.id)}
        </span>
        <Button size="sm" onClick={pick}>
          {isRecording() ? t("shortcuts.cancel") : t("shortcuts.edit")}
        </Button>
        <Button
          size="sm"
          appearance="ghost"
          disabled={!custom()}
          onClick={() => resetBinding(props.def.id)}
        >
          {t("settings.resetAction")}
        </Button>
      </div>
    </Row>
  );
}

/** 设置 → 快捷键：按分组列出全部命令，支持搜索、逐条改键与恢复默认。 */
export function ShortcutsSection() {
  const [query, setQuery] = createSignal("");
  const [error, setError] = createSignal<string | null>(null);
  useRecorder(setError);

  const groups = createMemo(() => {
    const needle = query().trim().toLowerCase();
    const matches = (def: KeyCommandDef): boolean => {
      if (!needle) return true;
      return (
        t(def.label).toLowerCase().includes(needle) ||
        def.id.toLowerCase().includes(needle) ||
        bindingLabel(def.id).toLowerCase().includes(needle)
      );
    };
    return KEY_GROUPS.map((group) => ({
      label: group.label,
      items: COMMANDS.filter((def) => def.group === group.label && matches(def)),
    })).filter((group) => group.items.length > 0);
  });

  const resetAll = (): void => {
    if (!window.confirm(t("shortcuts.resetAllConfirm"))) return;
    resetAllBindings();
    setError(null);
  };

  return (
    <>
      <Section title={t("settings.nav.shortcuts")}>
        <Row label={t("tool.search")} hint={t("shortcuts.hint")}>
          <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
            <Input
              class="sheet__input"
              value={query()}
              placeholder={t("tool.search")}
              onInput={setQuery}
            />
            <Button size="sm" appearance="ghost" onClick={resetAll}>
              {t("shortcuts.resetAll")}
            </Button>
          </div>
        </Row>
      </Section>

      <For each={groups()}>
        {(group) => (
          <Section title={t(group.label)}>
            <For each={group.items}>{(def) => <CommandRow def={def} error={error()} />}</For>
          </Section>
        )}
      </For>
    </>
  );
}
