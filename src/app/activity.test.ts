import { describe, expect, it } from "vitest";
import { activityDays, dayKey, recordWriting, wordsOn, wordsSince } from "./activity";
import { workspaceId } from "./workspaces";

describe("activity", () => {
  it("keeps writing words isolated per workspace and aggregates globally", () => {
    const today = dayKey(Date.now());
    const notesRoot = "D:/talc-test/notes-a";
    const blogRoot = "D:/talc-test/blog-b";
    const notesKey = workspaceId("notes", notesRoot);
    const blogKey = workspaceId("blog", blogRoot);

    recordWriting("notes", notesRoot, "", "hello world");
    recordWriting("notes", notesRoot, "hello", "hello world");
    recordWriting("blog", blogRoot, "", "一二三");

    expect(activityDays(notesKey)[today]).toBe(3);
    expect(activityDays(blogKey)[today]).toBe(3);
    expect(wordsOn(today, notesKey)).toBe(3);
    expect(wordsOn(today, blogKey)).toBe(3);
    expect(wordsSince(1, notesKey)).toBe(3);
    expect(wordsOn(today)).toBeGreaterThanOrEqual(6);
    expect(activityDays()[today]).toBeGreaterThanOrEqual(6);
  });
});
