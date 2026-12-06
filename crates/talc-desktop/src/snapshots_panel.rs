//! 历史版本对话框：列出快照、预览、写回。
//!
//! 对应原 `notes/snapshots/SnapshotsDialog.tsx`。快照由 `talc-vault` 在覆盖保存前生成
//! （20 份 / 7 天 / 15 秒最小间隔），这里只读、预览与回滚；回滚写盘后重建编辑器。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::theme::FONT_MONO;
use crate::workspace::Workspace;

impl Workspace {
    pub fn snapshots_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.snapshots_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut list = div()
            .id("snapshots-list")
            .w(px(220.0))
            .h_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(2.0))
            .p(px(metrics.sp_2));

        for snapshot in &self.snapshots {
            let id = snapshot.id;
            let selected = self.snapshot_selected == Some(id);
            list = list.child(
                div()
                    .px(px(metrics.sp_2))
                    .py(px(6.0))
                    .rounded(px(metrics.r_sm))
                    .bg(if selected {
                        colors.bg_active
                    } else {
                        colors.bg_sidebar
                    })
                    .text_size(px(metrics.fs_meta))
                    .text_color(if selected {
                        colors.text_1
                    } else {
                        colors.text_2
                    })
                    .hover(|style| style.bg(colors.bg_hover))
                    .child(format_time(snapshot.at))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.select_snapshot(id, cx)),
                    ),
            );
        }

        let preview = match &self.snapshot_preview {
            Some(text) => div()
                .id("snapshot-preview")
                .flex_1()
                .h_full()
                .overflow_y_scroll()
                .p(px(metrics.sp_3))
                .font_family(FONT_MONO)
                .text_size(px(metrics.fs_code))
                .line_height(px(metrics.fs_code * 1.6))
                .text_color(colors.text_body)
                .child(text.clone())
                .into_any_element(),
            None => div()
                .flex_1()
                .h_full()
                .p(px(metrics.sp_3))
                .text_size(px(metrics.fs_meta))
                .text_color(colors.text_3)
                .child(
                    self.snapshot_error
                        .clone()
                        .unwrap_or_else(|| "选择左侧版本预览".into()),
                )
                .into_any_element(),
        };

        Some(
            div()
                .absolute()
                .inset_0()
                .bg(gpui_kit::rgba(0x00000066))
                .flex()
                .items_center()
                .justify_center()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| this.close_snapshots(cx)),
                )
                .child(
                    div()
                        .w(px(720.0))
                        .h(px(480.0))
                        .flex()
                        .flex_col()
                        .rounded(px(metrics.r_lg))
                        .bg(colors.bg_elevated)
                        .border_1()
                        .border_color(colors.stroke_strong)
                        .overflow_hidden()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .items_center()
                                .justify_between()
                                .h(px(44.0))
                                .px(px(metrics.sp_4))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .items_center()
                                        .gap(px(metrics.sp_2))
                                        .child(icon("IconCalendar", 14.0, colors.text_2))
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_ui_lg))
                                                .text_color(colors.text_1)
                                                .child("历史版本"),
                                        ),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .items_center()
                                        .gap(px(metrics.sp_2))
                                        .child(if self.snapshot_selected.is_some() {
                                            div()
                                                .px(px(metrics.sp_2))
                                                .h(px(24.0))
                                                .flex()
                                                .items_center()
                                                .rounded(px(metrics.r_sm))
                                                .bg(colors.accent_soft)
                                                .text_size(px(metrics.fs_meta))
                                                .text_color(colors.text_1)
                                                .child("恢复此版本")
                                                .on_mouse_down(
                                                    MouseButton::Left,
                                                    cx.listener(|this, _, _, cx| {
                                                        this.restore_snapshot(cx)
                                                    }),
                                                )
                                                .into_any_element()
                                        } else {
                                            div().into_any_element()
                                        })
                                        .child(
                                            div()
                                                .p(px(metrics.sp_1))
                                                .rounded(px(metrics.r_sm))
                                                .hover(|style| style.bg(colors.bg_hover))
                                                .child(icon("IconX", 13.0, colors.text_2))
                                                .on_mouse_down(
                                                    MouseButton::Left,
                                                    cx.listener(|this, _, _, cx| {
                                                        this.close_snapshots(cx)
                                                    }),
                                                ),
                                        ),
                                ),
                        )
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .flex_1()
                                .min_h(px(0.0))
                                .child(list)
                                .child(div().w(px(1.0)).h_full().bg(colors.stroke))
                                .child(preview),
                        ),
                )
                .into_any_element(),
        )
    }
}

/// unix 秒 → `MM-DD HH:MM`（UTC）：足够给快照列表用，不引入时间库。
fn format_time(at: u64) -> String {
    let minutes = at / 60;
    let hours = (minutes / 60) % 24;
    let min_of_hour = minutes % 60;
    let days = minutes / 60 / 24;
    let (month, day) = civil_month_day(days as i64);
    format!("{month:02}-{day:02} {hours:02}:{min_of_hour:02}")
}

/// 1970-01-01 起的天数 → (月, 日)，用 Howard Hinnant 的 civil_from_days。
fn civil_month_day(days: i64) -> (u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let _ = y;
    (m as u32, d as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_epoch_as_month_and_day() {
        // 2025-12-06T20:21:00Z
        assert_eq!(format_time(1_765_052_460), "12-06 20:21");
        assert_eq!(format_time(0), "01-01 00:00");
    }
}
