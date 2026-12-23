import { createSignal } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { Checkbox } from "../kit/core/Checkbox";
import { loadCommitHistory } from "./commitHistory";
import { Menu, type MenuItem } from "./Menu";
import type { Git } from "./useGit";

function menuItems(git: Git, amend: boolean): MenuItem[] {
  const canUndo = git.info()?.has_head === true && !git.merging();
  return [
    {
      id: "all",
      label: t("git.commitAll"),
      onSelect: () => git.commit({ amend, stageAll: true }),
    },
    {
      id: "push",
      label: t("git.commitPush"),
      onSelect: () => git.commit({ amend, then: "push" }),
    },
    {
      id: "sync",
      label: t("git.commitSync"),
      onSelect: () => git.commit({ amend, then: "sync" }),
    },
    {
      id: "undo",
      label: t("git.undoCommit"),
      danger: true,
      disabled: !canUndo,
      onSelect: () => git.undoCommit(),
    },
  ];
}

interface KeyHandlers {
  submit: () => void;
  pick: (direction: -1 | 1) => void;
  reset: () => void;
}

function onKeyDown(
  event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  handlers: KeyHandlers,
) {
  const el = event.currentTarget;
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    handlers.submit();
    return;
  }
  if (event.key === "ArrowUp" && el.selectionStart === 0 && el.selectionEnd === 0) {
    event.preventDefault();
    handlers.pick(-1);
  } else if (event.key === "ArrowDown" && el.selectionStart === el.value.length) {
    event.preventDefault();
    handlers.pick(1);
  }
}

/** 提交框：多行输入、amend、提交分裂按钮、↑↓ 呼出最近提交信息。 */
export function CommitBox(props: { git: Git }) {
  const [amend, setAmend] = createSignal(false);
  const [cursor, setCursor] = createSignal(-1);

  const count = () => props.git.changes().length;
  const canCommit = () =>
    !props.git.busy() &&
    props.git.message().trim().length > 0 &&
    (count() > 0 || props.git.merging() || amend());

  const submit = () => {
    if (canCommit()) props.git.commit({ amend: amend() });
  };

  const toggleAmend = (checked: boolean) => {
    setAmend(checked);
    if (checked && props.git.message().trim() === "") {
      const last = props.git.log()[0];
      if (last) props.git.setMessage(last.subject);
    }
  };

  const pick = (direction: -1 | 1) => {
    const list = loadCommitHistory(props.git.root());
    if (list.length === 0) return;
    const next = Math.max(-1, Math.min(list.length - 1, cursor() + direction));
    setCursor(next);
    props.git.setMessage(next === -1 ? "" : (list[next] ?? ""));
  };

  return (
    <div class="gcommit">
      <textarea
        class="git-input"
        rows={3}
        placeholder={t("git.message")}
        value={props.git.message()}
        onInput={(event) => {
          setCursor(-1);
          props.git.setMessage(event.currentTarget.value);
        }}
        onKeyDown={(event) => onKeyDown(event, { submit, pick, reset: () => setCursor(-1) })}
      />
      <div class="gcommit__row">
        <label class="gcommit__amend">
          <Checkbox checked={amend()} onChange={toggleAmend} label={t("git.amend")} />
          <span>{t("git.amend")}</span>
        </label>
        <div class="gcommit__btns">
          <Button size="sm" tone="accent" disabled={!canCommit()} onClick={submit}>
            {t("git.commit")}
          </Button>
          <Menu
            class="git-mini gcommit__more"
            title={t("git.moreCommit")}
            label="▾"
            align="right"
            items={menuItems(props.git, amend())}
          />
        </div>
      </div>
    </div>
  );
}
