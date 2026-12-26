import { createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { createTemplate } from "./templates";
import { workspace } from "../store/workspace";
import { Button } from "../../ui/kit/core/Button";
import { isImeKey } from "../../app/ime";

/** 新建模板：一个只做一件事的小弹窗。
 *
 *  不塞进"新建笔记"那个弹窗里——那里是"挑模板"，这里是"写模板"，
 *  两件事的注意力完全不同；挤在一起会让人以为必须先写模板才能建笔记。 */

/** 保存模板。名字为空或没有库时返回 null，调用方据此保持弹窗。 */
async function persist(name: string, body: string): Promise<string | null> {
  const root = workspace.vault;
  const title = name.trim();
  if (!root || !title) return null;
  try {
    return await createTemplate(root, title, body);
  } catch {
    showToast(t("notes.template.failed"));
    return null;
  }
}

export function TemplateDialog(props: { onClose: () => void; onSaved: (path: string) => void }) {
  const [name, setName] = createSignal("");
  const [body, setBody] = createSignal("# {{title}}\n\n");
  const [busy, setBusy] = createSignal(false);

  const save = async (): Promise<void> => {
    if (busy()) return;
    setBusy(true);
    const path = await persist(name(), body());
    setBusy(false);
    if (!path) return;
    props.onSaved(path);
    props.onClose();
  };

  return (
    <Portal>
      <div class="ndiff" onClick={props.onClose}>
        <div class="ndiff__panel ndiff__panel--tiny" onClick={(event) => event.stopPropagation()}>
          <header class="ndiff__head">{t("notes.template.new")}</header>

          <div class="nnew__form">
            <label class="nnew__field">
              <span>{t("notes.template.name")}</span>
              <input
                class="nnew__input nnew__input--wide"
                value={name()}
                autofocus
                onInput={(event) => setName(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (isImeKey(event)) return;
                  if (event.key === "Enter") void save();
                }}
              />
            </label>

            <textarea
              class="nnew__editor"
              value={body()}
              onInput={(event) => setBody(event.currentTarget.value)}
            />
            <p class="nnew__hint">{t("notes.template.hint")}</p>
          </div>

          <footer class="ndiff__foot">
            <Button size="sm" onClick={props.onClose}>
              {t("settings.close")}
            </Button>
            <Button
              size="sm"
              tone="accent"
              disabled={name().trim().length === 0 || busy()}
              onClick={() => void save()}
            >
              {t("notes.template.save")}
            </Button>
          </footer>
        </div>
      </div>
    </Portal>
  );
}
