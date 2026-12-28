import { afterEach, describe, expect, it } from "vitest";
import { setLocale, t } from "../i18n";
import { tableHead } from "./format";
import { markPlaceholder } from "./kit/inlineMark";

afterEach(async () => {
  await setLocale("zh-CN");
});

describe("写入正文的占位文字跟随界面语言", () => {
  it("中文界面：行内格式、链接与表头都是中文占位", async () => {
    await setLocale("zh-CN");
    expect(markPlaceholder("bold")).toBe("粗体");
    expect(markPlaceholder("italic")).toBe("斜体");
    expect(markPlaceholder("strike")).toBe("删除线");
    expect(markPlaceholder("code")).toBe("代码");
    expect(t("editor.placeholder.linkText")).toBe("链接文字");
    expect(t("editor.placeholder.wiki")).toBe("双链");
    expect(tableHead()).toEqual(["列 1", "列 2", "列 3"]);
  });

  it("英文界面：占位文字与表头为英文，不把中文写进英文用户正文", async () => {
    await setLocale("en-US");
    expect(markPlaceholder("bold")).toBe("Bold");
    expect(markPlaceholder("italic")).toBe("Italic");
    expect(markPlaceholder("strike")).toBe("Strikethrough");
    expect(markPlaceholder("code")).toBe("Code");
    expect(t("editor.placeholder.linkText")).toBe("Link text");
    expect(t("editor.placeholder.wiki")).toBe("Wiki link");
    expect(tableHead()).toEqual(["Column 1", "Column 2", "Column 3"]);
    expect(t("editor.link.address")).toBe("Link URL");
    expect(t("editor.link.wikiTarget")).toBe("Wiki target");
    expect(t("editor.link.noteName")).toBe("Note name");
  });
});
