//! 提交图的泳道状态机：纯函数，输入「提交 oid + 父提交」，输出一行的绘制信息。
//!
//! 模型对齐 VS Code 的源码管理图：状态是一排**紧凑**的活跃泳道（没有空洞），
//! 每列记住"接下来在等哪个提交"及其颜色。
//!
//! - 当前提交所在的列由首父提交原样接替，颜色不变；
//! - 其余父提交追加到最右侧，颜色优先复用已在等待该提交的列；
//! - 根提交所在的列被移除，右侧的列整体左移；
//! - 同一提交被多列同时等待时保留重复列，走到该提交时其余列弯入节点列。

/// 调色板大小，与前端 `--git-lane-0..9` 的 10 个槽位对应。
pub const PALETTE: u8 = 10;

#[derive(Clone)]
struct Lane {
    id: String,
    color: u8,
}

pub struct LaneStep {
    /// 节点所在列。
    pub lane: u16,
    pub color: u8,
    /// 节点上方是否有来自上一行的竖线（提交此前已在泳道里等待）。
    pub from_above: bool,
    /// 贯穿本行的泳道：`(from, to, color)`，`from != to` 表示列左移。
    pub through: Vec<(u16, u16, u8)>,
    /// 同一提交在输入泳道里出现多次时，其余列 `(lane, color)` 从上方弯入节点。
    pub joins: Vec<(u16, u8)>,
    /// 除首父之外的父提交连线：`(to, color)`，`to` 是输出泳道里的列号。
    pub edges: Vec<(u16, u8)>,
}

#[derive(Default)]
pub struct Lanes {
    lanes: Vec<Lane>,
    next: u8,
}

/// 在 `lanes` 里挑一个还没被占用的颜色槽；都被占用时从 `next` 顺延。
fn pick_color(next: &mut u8, lanes: &[Lane]) -> u8 {
    for offset in 0..PALETTE {
        let candidate = (*next + offset) % PALETTE;
        if !lanes.iter().any(|lane| lane.color == candidate) {
            *next = (candidate + 1) % PALETTE;
            return candidate;
        }
    }
    let color = *next % PALETTE;
    *next = (color + 1) % PALETTE;
    color
}

impl Lanes {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn step(&mut self, oid: &str, parents: &[String]) -> LaneStep {
        let input = std::mem::take(&mut self.lanes);
        let first = input.iter().position(|lane| lane.id == oid);
        let circle = first.unwrap_or(input.len());
        let mut output: Vec<Lane> = Vec::with_capacity(input.len() + parents.len());
        let mut through: Vec<(u16, u16, u8)> = Vec::new();
        let mut joins: Vec<(u16, u8)> = Vec::new();
        let mut replaced = false;

        for (index, lane) in input.iter().enumerate() {
            if lane.id == oid {
                if !replaced && !parents.is_empty() {
                    // 首父接替当前列，颜色沿用
                    output.push(Lane {
                        id: parents[0].clone(),
                        color: lane.color,
                    });
                    replaced = true;
                } else if index != circle {
                    joins.push((index as u16, lane.color));
                }
                continue;
            }
            through.push((index as u16, output.len() as u16, lane.color));
            output.push(lane.clone());
        }

        let color = if let Some(index) = first {
            input[index].color
        } else if parents.is_empty() {
            pick_color(&mut self.next, &output)
        } else {
            // 新出现的 tip：首父追加到最右侧的新列
            let color = pick_color(&mut self.next, &output);
            output.push(Lane {
                id: parents[0].clone(),
                color,
            });
            color
        };

        let start = if parents.is_empty() { 0 } else { 1 };
        let mut extra: Vec<&str> = Vec::new();
        for parent in &parents[start..] {
            let color = output
                .iter()
                .find(|lane| lane.id == *parent)
                .map(|lane| lane.color)
                .unwrap_or_else(|| pick_color(&mut self.next, &output));
            output.push(Lane {
                id: parent.clone(),
                color,
            });
            extra.push(parent.as_str());
        }
        let edges: Vec<(u16, u8)> = extra
            .iter()
            .filter_map(|parent| {
                let to = output.iter().rposition(|lane| lane.id == **parent)?;
                Some((to as u16, output[to].color))
            })
            .collect();

        self.lanes = output;
        LaneStep {
            lane: circle as u16,
            color,
            from_above: first.is_some(),
            through,
            joins,
            edges,
        }
    }
}
