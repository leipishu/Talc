import { For, Show, createMemo } from "solid-js";
import type { JSX } from "solid-js";
import { t } from "../../../i18n";
import type { CoverFolderInfo, CoverImage, RemoteCover } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { CoverThumb } from "./CoverThumb";
import { coverKey, remoteKey, repoSrc } from "./coverDisplay";

function usageLabel(count: number): string {
  return count > 0 ? t("covers.usedBy", { count }) : t("covers.unused");
}

const cardStyle = (selected: boolean): JSX.CSSProperties => ({
  display: "flex",
  "flex-direction": "column",
  gap: "4px",
  padding: "6px",
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-md)",
  background: "var(--bg-canvas)",
  "text-align": "left",
  cursor: "pointer",
  "box-shadow": selected ? "inset 0 0 0 1.5px var(--accent)" : "none",
});

function ImageCard(props: { image: CoverImage; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      class="ui-hit"
      title={props.image.path}
      onClick={() => props.onSelect()}
      style={cardStyle(props.selected)}
    >
      <CoverThumb
        src={repoSrc(props.image.path)}
        alt={props.image.name}
        label={t("covers.previewFailed")}
        radius="var(--r-sm)"
      />
      <span
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-1)",
          overflow: "hidden",
          "text-overflow": "ellipsis",
          "white-space": "nowrap",
        }}
      >
        {props.image.name}
      </span>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {usageLabel(props.image.used_by.length)}
      </span>
    </button>
  );
}

function RemoteCard(props: { item: RemoteCover; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      class="ui-hit"
      title={props.item.url}
      onClick={() => props.onSelect()}
      style={cardStyle(props.selected)}
    >
      <CoverThumb
        src={props.item.url}
        alt={props.item.host}
        label={t("covers.previewFailed")}
        radius="var(--r-sm)"
      />
      <span
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-1)",
          overflow: "hidden",
          "text-overflow": "ellipsis",
          "white-space": "nowrap",
        }}
      >
        {props.item.host}
      </span>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {usageLabel(props.item.used_by.length)}
      </span>
    </button>
  );
}

function FolderSection(props: {
  folder: CoverFolderInfo;
  showPath: boolean;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
      <Show when={props.showPath}>
        <span
          title={props.folder.path}
          style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}
        >
          {props.folder.path} · {props.folder.images.length}
        </span>
      </Show>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(auto-fill, minmax(150px, 1fr))",
          gap: "10px",
        }}
      >
        <For each={props.folder.images}>
          {(image) => (
            <ImageCard
              image={image}
              selected={props.selected === coverKey(image.path)}
              onSelect={() => props.onSelect(coverKey(image.path))}
            />
          )}
        </For>
      </div>
    </div>
  );
}

function LibraryTabs(props: {
  folders: CoverFolderInfo[];
  remoteCount: number;
  folder: string;
  onFolder: (folder: string) => void;
}) {
  return (
    <div style={{ display: "flex", gap: "6px", "flex-wrap": "wrap", "align-items": "center" }}>
      <span style={{ "font-size": "var(--fs-ui)", "font-weight": 500, color: "var(--text-1)" }}>
        {t("covers.coverLibrary")}
      </span>
      <Button
        size="sm"
        appearance="ghost"
        on={props.folder === "all"}
        onClick={() => props.onFolder("all")}
      >
        {t("covers.allFolders")}
      </Button>
      <For each={props.folders}>
        {(item) => (
          <Button
            size="sm"
            appearance="ghost"
            title={item.path}
            on={props.folder === item.path}
            onClick={() => props.onFolder(item.path)}
          >
            {item.path.split("/").pop() ?? item.path} · {item.images.length}
          </Button>
        )}
      </For>
      <Show when={props.remoteCount > 0}>
        <Button
          size="sm"
          appearance="ghost"
          on={props.folder === "remote"}
          onClick={() => props.onFolder("remote")}
        >
          {t("covers.remoteLibrary")} · {props.remoteCount}
        </Button>
      </Show>
    </div>
  );
}

function RemoteSection(props: {
  remotes: RemoteCover[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.remoteLibrary")}
      </span>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(auto-fill, minmax(150px, 1fr))",
          gap: "10px",
        }}
      >
        <For each={props.remotes}>
          {(item) => (
            <RemoteCard
              item={item}
              selected={props.selected === remoteKey(item.url)}
              onSelect={() => props.onSelect(remoteKey(item.url))}
            />
          )}
        </For>
      </div>
    </div>
  );
}

/** 按封面视图的封面库：文件夹切换 + 封面网格（本地文件夹池与图床引用）。 */
export function CoverLibrary(props: {
  folders: CoverFolderInfo[];
  remotes: RemoteCover[];
  selected: string | null;
  folder: string;
  onFolder: (folder: string) => void;
  onSelect: (key: string) => void;
}) {
  const withImages = createMemo(() => props.folders.filter((item) => item.images.length > 0));
  const visible = createMemo(() => {
    if (props.folder === "all") return withImages();
    if (props.folder === "remote") return [];
    return withImages().filter((item) => item.path === props.folder);
  });
  const showRemotes = () =>
    (props.folder === "all" || props.folder === "remote") && props.remotes.length > 0;
  const empty = () => visible().length === 0 && !showRemotes();

  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "12px" }}>
      <LibraryTabs
        folders={withImages()}
        remoteCount={props.remotes.length}
        folder={props.folder}
        onFolder={props.onFolder}
      />
      <Show when={empty()}>
        <p class="art-hint" style={{ margin: "8px 4px" }}>
          {props.folder === "all" ? t("covers.emptyLibrary") : t("covers.emptyFolder")}
        </p>
      </Show>
      <For each={visible()}>
        {(item) => (
          <FolderSection
            folder={item}
            showPath={props.folder === "all"}
            selected={props.selected}
            onSelect={props.onSelect}
          />
        )}
      </For>
      <Show when={showRemotes()}>
        <RemoteSection
          remotes={props.remotes}
          selected={props.selected}
          onSelect={props.onSelect}
        />
      </Show>
    </div>
  );
}
