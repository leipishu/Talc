import { Show } from "solid-js";
import { route } from "../app/store";
import { BlogSidebar } from "./BlogSidebar";
import { NotesSidebar } from "./NotesSidebar";

export function Sidebar() {
  return (
    <aside class="sidebar">
      <Show when={route() === "blog"} fallback={<NotesSidebar />}>
        <BlogSidebar />
      </Show>
    </aside>
  );
}
