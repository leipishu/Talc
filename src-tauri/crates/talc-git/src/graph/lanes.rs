//! 提交图的 lane 状态机：纯函数，输入「提交 oid + 父提交」，输出一行的绘制信息。
//!
//! 状态是一排活跃列：每一列记住"这一列接下来在等哪个提交"，颜色随列分配，
//! 列被首父复用时颜色不变，释放后颜色可被新列取用。

/// 调色板大小，与前端 `--viz-series-*` 的 10 个槽位对应。
pub const PALETTE: u8 = 10;

pub struct LaneStep {
    pub lane: u16,
    pub color: u8,
    /// 处理后仍活跃、贯穿到下一行的列与颜色。
    pub through: Vec<(u16, u8)>,
    /// 从本行节点连到父提交所在列（`to`）及该列颜色。
    pub edges: Vec<(u16, u8)>,
}

#[derive(Default)]
pub struct Lanes {
    lanes: Vec<Option<String>>,
    colors: Vec<u8>,
    next: u8,
}

impl Lanes {
    pub fn new() -> Self {
        Self::default()
    }

    fn pick_color(&mut self) -> u8 {
        for offset in 0..PALETTE {
            let candidate = (self.next + offset) % PALETTE;
            let used = self
                .lanes
                .iter()
                .zip(self.colors.iter())
                .any(|(lane, color)| lane.is_some() && *color == candidate);
            if !used {
                self.next = (candidate + 1) % PALETTE;
                return candidate;
            }
        }
        let color = self.next % PALETTE;
        self.next = (color + 1) % PALETTE;
        color
    }

    fn allocate(&mut self, oid: String) -> usize {
        let color = self.pick_color();
        if let Some(index) = self.lanes.iter().position(Option::is_none) {
            self.lanes[index] = Some(oid);
            self.colors[index] = color;
            return index;
        }
        self.lanes.push(Some(oid));
        self.colors.push(color);
        self.lanes.len() - 1
    }

    fn find(&self, oid: &str) -> Option<usize> {
        self.lanes
            .iter()
            .position(|slot| slot.as_deref() == Some(oid))
    }

    pub fn step(&mut self, oid: &str, parents: &[String]) -> LaneStep {
        // 记录处理前哪些列已经活跃：新分配的列（合并父提交第一次出现）只画连线，
        // 不能在本行上方凭空冒出一段竖线。
        let was_active: Vec<bool> = self.lanes.iter().map(Option::is_some).collect();
        let lane = match self.find(oid) {
            Some(index) => index,
            None => self.allocate(oid.to_string()),
        };
        let color = self.colors[lane];
        self.lanes[lane] = None;

        let mut edges: Vec<(u16, u8)> = Vec::new();
        for (index, parent) in parents.iter().enumerate() {
            if let Some(existing) = self.find(parent) {
                let target_color = self.colors[existing];
                if !edges.iter().any(|(to, _)| *to as usize == existing) {
                    edges.push((existing as u16, target_color));
                }
                continue;
            }
            let target = if index == 0 {
                self.lanes[lane] = Some(parent.clone());
                self.colors[lane] = color;
                lane
            } else {
                self.allocate(parent.clone())
            };
            if !edges.iter().any(|(to, _)| *to as usize == target) {
                edges.push((target as u16, self.colors[target]));
            }
        }

        // 尾部空列裁掉，避免历史长了列数只增不减；中间的洞留给后续分支复用。
        while self.lanes.last().is_some_and(Option::is_none) {
            self.lanes.pop();
            self.colors.pop();
        }

        let through = self
            .lanes
            .iter()
            .enumerate()
            .filter_map(|(index, slot)| {
                let active = slot.is_some();
                let carried = was_active.get(index).copied().unwrap_or(false);
                (active && (index == lane || carried))
                    .then(|| (index as u16, self.colors[index]))
            })
            .collect();
        LaneStep {
            lane: lane as u16,
            color,
            through,
            edges,
        }
    }
}
