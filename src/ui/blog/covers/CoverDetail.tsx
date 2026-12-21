import { For, Show, createMemo } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage, CoverIndex, RemoteCover } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { MetaRow } from "./CoverMeta";
import { CoverThumb } from "./CoverThumb";
import { formatBytes, repoSrc } from "./coverDisplay";

interface PickedRepo {
  kind: "repo";
  image: CoverImage;
  folder: string;
}

interface PickedRemote {
  kind: "remote";
  remote: RemoteCover;
}

type Picked = PickedRepo | PickedRemote;

function UseRow(props: { index: CoverIndex; path: string; onOpen: (path: string) => void }) {
  const article = () => props.index.articles.find((item) => item.path === props.path);
  return (
    <button
      type="button"
      class="ui-hit"
      title={props.path}
      onClick={() => props.onOpen(props.path)}
      style={{
        display: "flex",
        "align-items": "center",
        gap: "8px",
        padding: "6px 8px",
        border: "1px solid var(--stroke)",
        "border-radius": "var(--r-md)",
        background: "var(--bg-canvas)",
        cursor: "pointer",
        "text-align": "left",
      }}
    >
      <div style={{ "min-width": "0", flex: "1" }}>
        <div
          style={{
            "font-size": "var(--fs-ui)",
            color: "var(--text-1)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {article()?.title || props.path}
        </div>
        <div
          style={{
            "font-size": "var(--fs-meta)",
            color: "var(--text-3)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {props.path}
        </div>
      </div>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {article()?.date.slice(0, 10) ?? ""}
      </span>
    </button>
  );
}

function UsedBy(props: { index: CoverIndex; paths: string[]; onOpen: (path: string) => void }) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "8px" }}>
      <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
        <span style={{ "font-size": "var(--fs-ui)", "font-weight": 500, color: "var(--text-1)" }}>
          {t("covers.usedByArticles")}
        </span>
        <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
          {props.paths.length}
        </span>
      </div>
      <Show
        when={props.paths.length > 0}
        fallback={
          <p class="art-hint" style={{ margin: "0 4px" }}>
            {t("covers.usedByNone")}
          </p>
        }
      >
        <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
          <For each={props.paths}>
            {(path) => <UseRow index={props.index} path={path} onOpen={props.onOpen} />}
          </For>
        </div>
      </Show>
    </div>
  );
}

function RepoBody(props: {
  item: PickedRepo;
  index: CoverIndex;
  onAssign: (value: string, label: string) => void;
  onRename: (path: string) => void;
  onResize: (path: string) => void;
  onDelete: (path: string) => void;
  onOpen: (path: string) => void;
}) {
  const image = () => props.item.image;
  const dims = () =>
    image().width && image().height ? `${image().width} × ${image().height}` : "—";
  return (
    <>
      <CoverThumb
        src={repoSrc(image().path)}
        alt={image().name}
        label={t("covers.previewFailed")}
      />
      <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
        <MetaRow label={t("covers.path")} value={image().path} mono />
        <MetaRow label={t("covers.url")} value={image().url} mono />
        <MetaRow label={t("covers.folder")} value={props.item.folder} mono />
        <MetaRow label={t("covers.size")} value={dims()} />
        <MetaRow label={t("covers.bytes")} value={formatBytes(image().bytes)} />
      </div>
      <div style={{ display: "flex", gap: "6px", "flex-wrap": "wrap" }}>
        <Button size="sm" tone="accent" onClick={() => props.onAssign(image().url, image().name)}>
          {t("covers.assign")}
        </Button>
        <Button size="sm" appearance="ghost" onClick={() => props.onRename(image().path)}>
          {t("covers.rename")}
        </Button>
        <Button size="sm" appearance="ghost" onClick={() => props.onResize(image().path)}>
          {t("covers.resize")}
        </Button>
        <Button
          size="sm"
          appearance="ghost"
          tone="danger"
          onClick={() => props.onDelete(image().path)}
        >
          {t("covers.delete")}
        </Button>
      </div>
      <UsedBy index={props.index} paths={image().used_by} onOpen={props.onOpen} />
    </>
  );
}

function RemoteBody(props: {
  item: PickedRemote;
  index: CoverIndex;
  onAssign: (value: string, label: string) => void;
  onOpen: (path: string) => void;
}) {
  const remote = () => props.item.remote;
  return (
    <>
      <CoverThumb src={remote().url} alt={remote().host} label={t("covers.previewFailed")} />
      <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
        <MetaRow label={t("covers.remoteHost")} value={remote().host} mono />
        <MetaRow label={t("covers.remoteUrl")} value={remote().url} mono />
      </div>
      <Button size="sm" tone="accent" onClick={() => props.onAssign(remote().url, remote().host)}>
        {t("covers.assign")}
      </Button>
      <UsedBy index={props.index} paths={remote().used_by} onOpen={props.onOpen} />
    </>
  );
}

function pick(index: CoverIndex, selected: string | null): Picked | null {
  if (!selected) return null;
  if (selected.startsWith("remote:")) {
    const url = selected.slice("remote:".length);
    const remote = index.remotes.find((item) => item.url === url);
    return remote ? { kind: "remote", remote } : null;
  }
  const path = selected.slice("repo:".length);
  for (const folder of index.folders) {
    const image = folder.images.find((item) => item.path === path);
    if (image) return { kind: "repo", image, folder: folder.path };
  }
  return null;
}

/** 按封面视图的详情：选中封面的信息与正在使用它的文章（可点开编辑器）。 */
export function CoverDetail(props: {
  index: CoverIndex;
  selected: string | null;
  onAssign: (value: string, label: string) => void;
  onRename: (path: string) => void;
  onResize: (path: string) => void;
  onDelete: (path: string) => void;
  onOpen: (path: string) => void;
}) {
  const picked = createMemo(() => pick(props.index, props.selected));
  const repo = () => {
    const item = picked();
    return item?.kind === "repo" ? item : null;
  };
  const remote = () => {
    const item = picked();
    return item?.kind === "remote" ? item : null;
  };

  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "10px" }}>
      <Show
        when={picked()}
        fallback={
          <p class="art-hint" style={{ margin: "8px 4px" }}>
            {t("covers.selectCover")}
          </p>
        }
      >
        <Show when={repo()}>
          {(item) => (
            <RepoBody
              item={item()}
              index={props.index}
              onAssign={props.onAssign}
              onRename={props.onRename}
              onResize={props.onResize}
              onDelete={props.onDelete}
              onOpen={props.onOpen}
            />
          )}
        </Show>
        <Show when={remote()}>
          {(item) => (
            <RemoteBody
              item={item()}
              index={props.index}
              onAssign={props.onAssign}
              onOpen={props.onOpen}
            />
          )}
        </Show>
      </Show>
    </div>
  );
}
