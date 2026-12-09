import { Show, createSignal, onMount } from "solid-js";
import { fileIcon, pickFileIcon } from "../../../app/integration";
import { showToast } from "../../../app/store";
import { t, type MessageKey } from "../../../i18n";
import {
  fileAssocApply,
  fileAssocStatus,
  isDesktop,
  openDefaultApps,
  type Association,
  type FileIconStyle,
} from "../../../ipc";
import { errorText } from "../../../notes/errors";
import { Button } from "../../kit/core/Button";
import { Segmented } from "../../kit/core/Segmented";
import { Toggle } from "../../kit/core/Toggle";
import { Empty, Row, Section } from "../controls";

/** 图标风格：与 `src-tauri/icons/md-file-*.ico` 两份资源同名。 */
const STYLES: { id: FileIconStyle; label: MessageKey }[] = [
  { id: "light", label: "settings.fileIconLight" },
  { id: "dark", label: "settings.fileIconDark" },
];

/** 关联状态那一行：已设为默认就打勾，否则给按钮。
 *
 *  勾由 `isDefault` 决定，不由"点过按钮"决定——Windows 会用 UserChoice 覆盖
 *  我们写的键，凭记忆画出来的勾只会骗人。 */
function AssocRow(props: { assoc: Association | null; busy: boolean; onConnect: () => void }) {
  const isDefault = (): boolean => props.assoc?.isDefault === true;

  return (
    <Row
      label={isDefault() ? t("settings.fileAssocOn") : t("settings.fileAssoc")}
      hint={t("settings.fileAssocHint")}
    >
      <Show
        when={isDefault()}
        fallback={
          <Button
            size="sm"
            disabled={props.busy || props.assoc === null}
            onClick={() => props.onConnect()}
          >
            {t("settings.fileAssocAction")}
          </Button>
        }
      >
        <Toggle on disabled onChange={() => undefined} label={t("settings.fileAssocOn")} />
      </Show>
    </Row>
  );
}

function IconRow(props: { onPick: (style: FileIconStyle) => void }) {
  return (
    <Row label={t("settings.fileIcon")} hint={t("settings.fileIconHint")}>
      <Segmented
        value={fileIcon()}
        options={STYLES.map((item) => ({ id: item.id, label: t(item.label) }))}
        onPick={(style) => props.onPick(style)}
      />
    </Row>
  );
}

/** 系统集成：`.md` 关联 + 文件类型图标。
 *
 *  状态只有两个可信来源：Rust 读注册表，或用户刚点完按钮后的重新读取。 */
export function IntegrationSection() {
  const [assoc, setAssoc] = createSignal<Association | null>(null);
  const [busy, setBusy] = createSignal(false);

  const refresh = async (): Promise<void> => {
    if (!isDesktop) return;
    try {
      setAssoc(await fileAssocStatus());
    } catch {
      // 读不到就当没注册：按钮还在，用户可以再点一次
      setAssoc(null);
    }
  };

  onMount(() => {
    void refresh();
  });

  const connect = async (): Promise<void> => {
    setBusy(true);
    try {
      await fileAssocApply(fileIcon());
      const next = await fileAssocStatus();
      setAssoc(next);
      showToast(t(next.isDefault ? "settings.fileAssocDone" : "settings.fileAssocPending"));
      // 已经有别的程序占着 UserChoice 时，注册表写入合法但不生效，
      // 直接把用户送到唯一能改它的地方，比反复提示"请手动设置"有用。
      if (!next.isDefault) await openDefaultApps().catch(() => undefined);
    } catch (error) {
      showToast(t("settings.fileAssocFailed", { reason: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  const switchIcon = async (style: FileIconStyle): Promise<void> => {
    pickFileIcon(style);
    if (assoc()?.registered !== true) return;
    try {
      await fileAssocApply(style);
      await refresh();
    } catch (error) {
      showToast(t("settings.fileAssocFailed", { reason: errorText(error) }));
    }
  };

  return (
    <Section title={t("settings.nav.integration")}>
      <Show
        when={assoc()?.supported !== false}
        fallback={
          <Empty
            title={t("settings.fileAssocUnsupported")}
            body={t("settings.fileAssocUnsupportedBody")}
          />
        }
      >
        <AssocRow assoc={assoc()} busy={busy()} onConnect={() => void connect()} />
        <Row label={t("settings.fileAssocSettings")} hint={t("settings.fileAssocSettingsHint")}>
          <Button size="sm" onClick={() => void openDefaultApps().catch(() => undefined)}>
            {t("settings.fileAssocSettingsAction")}
          </Button>
        </Row>
      </Show>
      <IconRow onPick={(style) => void switchIcon(style)} />
    </Section>
  );
}
