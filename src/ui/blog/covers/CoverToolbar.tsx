import { Show } from "solid-js";
import type { JSX } from "solid-js";
import type { CoverStatusFilter, CoverView } from "../../../app/covers";
import { t } from "../../../i18n";
import type { GroupInfo } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Segmented } from "../../kit/core/Segmented";
import { Select } from "../../Select";
import { NO_PRESS } from "./noPress";

const barStyle: JSX.CSSProperties = {
  ...NO_PRESS,
  "align-items": "center",
  "flex-wrap": "wrap",
  gap: "8px",
  padding: "8px 10px 6px",
};

interface FilterProps {
  group: string;
  status: CoverStatusFilter;
  query: string;
  groups: GroupInfo[];
  onGroup: (group: string) => void;
  onStatus: (status: CoverStatusFilter) => void;
  onQuery: (query: string) => void;
}

function statusOptions() {
  return [
    { id: "all", label: t("covers.status.all") },
    { id: "none", label: t("covers.status.none") },
    { id: "repo", label: t("covers.status.repo") },
    { id: "repo_missing", label: t("covers.status.repo_missing") },
    { id: "remote", label: t("covers.status.remote") },
  ];
}

/** 按文章视图的筛选：扫描组、状态、搜索。 */
function CoverFilters(props: FilterProps) {
  const groupOptions = () => [
    { id: "all", label: t("covers.groupAll") },
    ...props.groups.map((item) => ({ id: item.id, label: item.name || item.id })),
  ];
  return (
    <>
      <Show when={props.groups.length > 1}>
        <div style={{ width: "160px" }}>
          <Select
            value={props.group}
            options={groupOptions()}
            onChange={props.onGroup}
            label={t("covers.group")}
          />
        </div>
      </Show>
      <div style={{ width: "130px" }}>
        <Select
          value={props.status}
          options={statusOptions()}
          onChange={(id) => props.onStatus(id as CoverStatusFilter)}
          label={t("covers.statusLabel")}
        />
      </div>
      <input
        class="art-new__input"
        style={{ "max-width": "220px", "min-width": "120px" }}
        placeholder={t("covers.search")}
        aria-label={t("covers.search")}
        value={props.query}
        onInput={(event) => props.onQuery(event.currentTarget.value)}
      />
    </>
  );
}

interface ToolbarProps extends FilterProps {
  view: CoverView;
  loading: boolean;
  onView: (view: CoverView) => void;
  onRefresh: () => void;
  onUpload: () => void;
  pagesAvailable: boolean;
  pagesShown: boolean;
  onTogglePages: () => void;
}

/** 工作台顶栏：视图切换、筛选、重扫。 */
export function CoverToolbar(props: ToolbarProps) {
  return (
    <div class="art-new" style={barStyle}>
      <span style={{ "font-size": "var(--fs-ui-lg)", "font-weight": 500, color: "var(--text-1)" }}>
        {t("covers.title")}
      </span>
      <Segmented
        size="sm"
        role="tablist"
        label={t("covers.title")}
        value={props.view}
        options={[
          { id: "articles", label: t("covers.viewArticles") },
          { id: "covers", label: t("covers.viewCovers") },
        ]}
        onPick={props.onView}
      />
      <Show when={props.pagesAvailable}>
        <Button
          size="sm"
          appearance="ghost"
          on={props.pagesShown}
          title={t("covers.showPagesHint")}
          onClick={() => props.onTogglePages()}
        >
          {t("covers.showPages")}
        </Button>
      </Show>
      <Show when={props.view === "articles"}>
        <CoverFilters
          group={props.group}
          status={props.status}
          query={props.query}
          groups={props.groups}
          onGroup={props.onGroup}
          onStatus={props.onStatus}
          onQuery={props.onQuery}
        />
      </Show>
      <div style={{ "margin-left": "auto", display: "flex", gap: "6px", "align-items": "center" }}>
        <Show when={props.loading}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
            {t("covers.loading")}
          </span>
        </Show>
        <Button size="sm" tone="accent" onClick={() => props.onUpload()}>
          {t("covers.upload")}
        </Button>
        <Button size="sm" appearance="ghost" onClick={() => props.onRefresh()}>
          {t("covers.refresh")}
        </Button>
      </div>
    </div>
  );
}
