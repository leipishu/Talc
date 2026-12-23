import home from "./content/notes/首页.md?raw";
import mapCity from "./content/notes/地图/城市研究地图.md?raw";
import mapCog from "./content/notes/地图/认知科学地图.md?raw";
import mapWrite from "./content/notes/地图/写作工坊地图.md?raw";
import fifteenMin from "./content/notes/城市/十五分钟生活圈.md?raw";
import walkability from "./content/notes/城市/步行性.md?raw";
import frontage from "./content/notes/城市/街道界面.md?raw";
import jacobs from "./content/notes/城市/雅各布斯与街道眼.md?raw";
import commute from "./content/notes/城市/潮汐式通勤.md?raw";
import park from "./content/notes/城市/口袋公园观察.md?raw";
import spaced from "./content/notes/认知/间隔重复.md?raw";
import recall from "./content/notes/认知/主动回忆.md?raw";
import summary from "./content/notes/认知/渐进式总结.md?raw";
import zettel from "./content/notes/认知/卡片盒笔记法.md?raw";
import flow from "./content/notes/认知/心流通道.md?raw";
import links from "./content/notes/写作/双链与涌现.md?raw";
import cardsToEssay from "./content/notes/写作/从卡片到长文.md?raw";
import styleList from "./content/notes/写作/风格清单.md?raw";
import column from "./content/notes/项目/城市系列专栏.md?raw";
import schedule from "./content/notes/项目/专栏排期.md?raw";
import day21 from "./content/notes/日记/2026-12-21.md?raw";
import day22 from "./content/notes/日记/2026-12-22.md?raw";
import day23 from "./content/notes/日记/2026-12-23.md?raw";
import day24 from "./content/notes/日记/2026-12-24.md?raw";
import tplDaily from "./content/notes/模板/日记模板.md?raw";
import tplMeeting from "./content/notes/模板/会议记录.md?raw";
import tplBook from "./content/notes/模板/读书笔记.md?raw";
import tplWeek from "./content/notes/模板/周计划.md?raw";
import bookJacobs from "./content/notes/书籍/美国大城市的死与生.md?raw";
import bookReading from "./content/notes/书籍/如何阅读一本书.md?raw";
import archive2025 from "./content/notes/归档/2025年终复盘.md?raw";
import rainyWindow from "./content/notes/随记/雨天窗边.md?raw";
import { IMAGE_ASSETS } from "./assets";

export interface DemoNoteFile {
  path: string;
  text: string;
}

const NOTE_SOURCES: [string, string][] = [
  ["首页.md", home],
  ["地图/城市研究地图.md", mapCity],
  ["地图/认知科学地图.md", mapCog],
  ["地图/写作工坊地图.md", mapWrite],
  ["城市/十五分钟生活圈.md", fifteenMin],
  ["城市/步行性.md", walkability],
  ["城市/街道界面.md", frontage],
  ["城市/雅各布斯与街道眼.md", jacobs],
  ["城市/潮汐式通勤.md", commute],
  ["城市/口袋公园观察.md", park],
  ["认知/间隔重复.md", spaced],
  ["认知/主动回忆.md", recall],
  ["认知/渐进式总结.md", summary],
  ["认知/卡片盒笔记法.md", zettel],
  ["认知/心流通道.md", flow],
  ["写作/双链与涌现.md", links],
  ["写作/从卡片到长文.md", cardsToEssay],
  ["写作/风格清单.md", styleList],
  ["项目/城市系列专栏.md", column],
  ["项目/专栏排期.md", schedule],
  ["日记/2026-12-21.md", day21],
  ["日记/2026-12-22.md", day22],
  ["日记/2026-12-23.md", day23],
  ["日记/2026-12-24.md", day24],
  ["模板/日记模板.md", tplDaily],
  ["模板/会议记录.md", tplMeeting],
  ["模板/读书笔记.md", tplBook],
  ["模板/周计划.md", tplWeek],
  ["书籍/美国大城市的死与生.md", bookJacobs],
  ["书籍/如何阅读一本书.md", bookReading],
  ["归档/2025年终复盘.md", archive2025],
  ["随记/雨天窗边.md", rainyWindow],
];

export const DEMO_NOTE_FILES: DemoNoteFile[] = NOTE_SOURCES.map(([path, text]) => ({ path, text }));

export const DEMO_ATTACHMENT_FILES: DemoNoteFile[] = IMAGE_ASSETS.filter((item) =>
  item.rel.startsWith("附件/"),
).map((item) => ({ path: item.rel, text: item.svg }));

export const DEMO_BOOKMARKS = [
  { path: "首页.md", title: "首页 · 领域地图入口", line: null, at: Date.now() - 3600_000 },
  {
    path: "城市/十五分钟生活圈.md",
    title: "十五分钟生活圈",
    line: null,
    at: Date.now() - 7200_000,
  },
  {
    path: "认知/间隔重复.md",
    title: "间隔重复 · 记忆保持率公式",
    line: 17,
    at: Date.now() - 10800_000,
  },
  {
    path: "项目/城市系列专栏.md",
    title: "专栏核心论点块引用",
    line: 27,
    at: Date.now() - 18000_000,
  },
];

export const DEMO_RECENT = [
  "首页.md",
  "城市/十五分钟生活圈.md",
  "项目/城市系列专栏.md",
  "日记/2026-12-23.md",
  "认知/卡片盒笔记法.md",
];
