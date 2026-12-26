import { For, Show } from "solid-js";
import { closeRequest, type CloseRequest } from "../../app/closeAsk";
import { cancelClose, discardAndClose, saveAndClose } from "../../app/closeConfirm";
import { sessions, tabName } from "../../app/modes/store";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { Dialog } from "../kit/overlay/Dialog";

const MAX_LISTED = 5;

/** 待关闭标签的显示名（已删掉的记录忽略）。 */
function requestNames(request: CloseRequest): string[] {
  return request.tabIds
    .map((id) => sessions[request.mode].tabs.find((tab) => tab.id === id))
    .filter((tab) => tab !== undefined)
    .map((tab) => tabName(tab));
}

function NameList(props: { names: string[] }) {
  return (
    <ul
      style={{
        margin: "0",
        padding: "0 0 0 18px",
        "font-size": "var(--fs-meta)",
        color: "var(--text-3)",
      }}
    >
      <For each={props.names.slice(0, MAX_LISTED)}>{(name) => <li>{name}</li>}</For>
      <Show when={props.names.length > MAX_LISTED}>
        <li>{t("tab.closeConfirmMore", { count: props.names.length - MAX_LISTED })}</li>
      </Show>
    </ul>
  );
}

function ConfirmBody(props: { request: CloseRequest }) {
  const names = () => requestNames(props.request);
  return (
    <Dialog label={t("tab.closeConfirmTitle")} size="sm" onClose={cancelClose}>
      <header class="sheet__head">
        <h2>{t("tab.closeConfirmTitle")}</h2>
      </header>
      <div
        style={{ display: "flex", "flex-direction": "column", gap: "8px", padding: "12px 16px" }}
      >
        <p style={{ margin: "0", "font-size": "var(--fs-ui)", color: "var(--text-2)" }}>
          {props.request.batch
            ? t("tab.closeConfirmMany", { count: props.request.tabIds.length })
            : t("tab.closeConfirmOne", { name: names()[0] ?? "" })}
        </p>
        <Show when={props.request.batch}>
          <NameList names={names()} />
        </Show>
      </div>
      <footer class="ui-dialog__foot">
        <Button size="sm" appearance="ghost" onClick={cancelClose}>
          {t("tab.closeCancel")}
        </Button>
        <Button
          size="sm"
          tone="danger"
          appearance="ghost"
          onClick={() => discardAndClose(props.request)}
        >
          {t("tab.closeDiscard")}
        </Button>
        <Button size="sm" tone="accent" onClick={() => void saveAndClose(props.request)}>
          {t("tab.closeSave")}
        </Button>
      </footer>
    </Dialog>
  );
}

/** 关闭脏标签前的确认框：保存并关闭 / 不保存关闭 / 取消。
 *  挂在共享外壳根部，标签 ×、Ctrl+W、右键菜单、关整栏都走同一个确认入口。 */
export function CloseConfirmDialog() {
  return <Show when={closeRequest()}>{(request) => <ConfirmBody request={request()} />}</Show>;
}
