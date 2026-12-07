//! 一万篇夹具上的索引基准。
//!
//! 只跑显式命令，不进单测：
//!   cargo run --release -p talc-index --example bench -- --notes 10000 --dir .perf/fixture
//!
//! 夹具按固定种子生成、可复用；第二次运行只做测量。所有指标以毫秒为单位，
//! JSON 走 stdout（给 tools/bench.mjs 解析），人看的表格走 stderr。

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use talc_index::{GraphQuery, Index, IndexState};

const SEED: u64 = 0x7a1c_2026;
/// 夹具格式版本：生成规则变了要 +1，否则会一直复用旧夹具。
const FIXTURE_VERSION: u32 = 1;
const MARKER: &str = ".bench-fixture";

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        self.0
    }

    fn below(&mut self, bound: usize) -> usize {
        if bound == 0 {
            return 0;
        }
        (self.next() >> 33) as usize % bound
    }
}

fn main() {
    if let Err(message) = run() {
        eprintln!("bench: {message}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let mut notes = 10_000usize;
    let mut dir = PathBuf::from(".perf/fixture");
    let mut reuse = true;

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--notes" => {
                let value = args
                    .next()
                    .ok_or_else(|| "--notes 需要一个数字".to_string())?;
                notes = value
                    .parse()
                    .map_err(|_| format!("--notes 不是数字：{value}"))?;
            }
            "--dir" => {
                dir = PathBuf::from(
                    args.next()
                        .ok_or_else(|| "--dir 需要一个路径".to_string())?,
                );
            }
            "--fresh" => reuse = false,
            other => return Err(format!("未知参数：{other}")),
        }
    }

    let fixture_start = Instant::now();
    let generated = fixture(&dir, notes, reuse)?;
    let fixture_ms = elapsed(fixture_start);

    // 夹具生成完毕后先记一个进程基线：80MB 的预算说的是"索引占用的增量"，
    // 不是把运行时与分配器的固定开销也算进去。
    let base_rss = rss_mb();
    let build_start = Instant::now();
    let mut index = Index::build(&dir).map_err(app_error)?;
    let build_ms = elapsed(build_start);

    let search_p95_ms = search_bench(&index, 8);
    let incremental_ms = incremental(&mut index, &dir)?;
    let graph_ms = {
        let start = Instant::now();
        let data = index.graph(&GraphQuery::default());
        let ms = elapsed(start);
        eprintln!("图谱：{} 节点 / {} 边", data.nodes.len(), data.edges.len());
        ms
    };
    let save_ms = {
        let start = Instant::now();
        index.save().map_err(app_error)?;
        elapsed(start)
    };
    let index_bytes = std::fs::metadata(dir.join(".talc/index/index.v1"))
        .map(|meta| meta.len())
        .unwrap_or(0);

    let status = index.status(IndexState::Ready);
    // 先把驻留内存量下来，再丢掉索引去读缓存：两个索引同时在场会把 RSS 算成两倍
    let build_rss = rss_mb();
    drop(index);

    let (cache_load_ms, cache_rss) = {
        let start = Instant::now();
        let cached = Index::open(&dir).map_err(app_error)?;
        let ms = elapsed(start);
        eprintln!("缓存读回 {} 篇", cached.note_count());
        (ms, rss_mb())
    };
    let peak_rss = [build_rss, cache_rss]
        .into_iter()
        .flatten()
        .fold(None::<f64>, |max, value| {
            Some(max.map_or(value, |m| m.max(value)))
        });
    // 预算量"索引常驻"而不是读缓存的瞬时峰值：解析 JSON 时那一大段临时字符串
    // 会被分配器扣住，等函数返回也未必还给系统，用它判会虚高十几 MB。
    let memory_mb = build_rss.map(|value| (value - base_rss.unwrap_or(0.0)).max(0.0));
    let origin = if generated {
        "重新生成"
    } else {
        "复用缓存"
    };
    eprintln!(
        "夹具 {} 篇（{origin}），构建 {:.1}ms，增量 {:.1}ms，搜索 p95 {:.1}ms，落盘 {:.1}ms",
        status.notes, build_ms, incremental_ms, search_p95_ms, save_ms
    );

    let report = serde_json::json!({
        "fixture": {
            "notes": status.notes,
            "generated": generated,
            "generateMs": fixture_ms,
            "indexBytes": index_bytes,
        },
        "metrics": {
            "buildMs": build_ms,
            "incrementalMs": incremental_ms,
            "searchP95Ms": search_p95_ms,
            "graphMs": graph_ms,
            "saveMs": save_ms,
            "cacheLoadMs": cache_load_ms,
            "memoryMb": memory_mb,
            "links": status.links,
            "rev": status.rev,
        },
        "rss": {
            "beforeMb": base_rss,
            "buildMb": build_rss,
            "cacheMb": cache_rss,
            "peakMb": peak_rss,
        },
        "runtime": {
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
        },
    });

    println!(
        "{}",
        serde_json::to_string(&report).map_err(|err| format!("序列化失败：{err}"))?
    );
    Ok(())
}

fn app_error(error: talc_core::AppError) -> String {
    format!("{}: {}", error.code, error.detail)
}

fn elapsed(start: Instant) -> f64 {
    let duration: Duration = start.elapsed();
    duration.as_secs_f64() * 1000.0
}

/// 当前进程常驻内存（MB）。Linux 读 /proc/self/statm 的常驻页数；
/// 其他平台没有零依赖的可靠读法，返回 None，由基准脚本跳过这一项。
#[cfg(target_os = "linux")]
fn rss_mb() -> Option<f64> {
    let statm = std::fs::read_to_string("/proc/self/statm").ok()?;
    let resident: u64 = statm.split_whitespace().nth(1)?.parse().ok()?;
    // statm 的单位是页；Linux 用户态常见页大小 4KB，足以做 80MB 量级的判断
    Some(resident as f64 * 4096.0 / (1024.0 * 1024.0))
}

#[cfg(not(target_os = "linux"))]
fn rss_mb() -> Option<f64> {
    None
}

/// 生成（或复用）夹具库。返回 true 表示这次真的写了磁盘。
fn fixture(dir: &Path, notes: usize, reuse: bool) -> Result<bool, String> {
    let marker = dir.join(MARKER);
    if reuse {
        if let Ok(text) = std::fs::read_to_string(&marker) {
            if text.trim() == fixture_key(notes) {
                return Ok(false);
            }
        }
    }

    if dir.exists() {
        std::fs::remove_dir_all(dir).map_err(|err| format!("清理旧夹具失败：{err}"))?;
    }
    std::fs::create_dir_all(dir).map_err(|err| format!("创建夹具目录失败：{err}"))?;

    let mut rng = Rng(SEED);
    for i in 0..notes {
        let folder = dir.join(format!("folder-{:02}", i % 50));
        // 前 50 篇把 50 个目录建出来，后面直接复用
        if i < 50 {
            std::fs::create_dir_all(&folder).map_err(|err| format!("创建目录失败：{err}"))?;
        }
        let text = note_text(i, notes, &mut rng);
        let path = folder.join(format!("note-{i:04}.md"));
        std::fs::write(&path, text).map_err(|err| format!("写夹具失败：{err}"))?;
    }

    std::fs::write(&marker, fixture_key(notes)).map_err(|err| format!("写标记失败：{err}"))?;
    Ok(true)
}

fn fixture_key(notes: usize) -> String {
    format!("{FIXTURE_VERSION}:{notes}")
}

fn note_text(i: usize, total: usize, rng: &mut Rng) -> String {
    let first = rng.below(total);
    let second = rng.below(total);
    let third = rng.below(total);
    let topic = i % 7;

    let mut text = String::with_capacity(1_200);
    text.push_str("---\n");
    text.push_str(&format!("tags: [bench, topic-{topic}]\n"));
    text.push_str(&format!("aliases: [别名-{i:04}]\n"));
    text.push_str("---\n\n");
    text.push_str(&format!("# 笔记 {i:04}\n\n"));
    text.push_str("这是夹具库的一篇笔记，用来测量索引、搜索与图谱。\n");
    text.push_str("它包含若干链接，保证反向索引里有真实的边。\n\n");
    text.push_str("## 小节\n\n");
    text.push_str("- 第一段：写作是思考的延伸。\n");
    text.push_str("- 第二段：链接把笔记连成网。\n");
    text.push_str("- 第三段：搜索验证索引是否就绪。\n\n");
    text.push_str(&format!(
        "[[note-{first:04}]] 与 [[note-{second:04}]] 是两条普通链接。\n"
    ));
    text.push_str(&format!("![[note-{third:04}]] 是一条嵌入。\n"));
    text.push_str(&format!(
        "[[不存在的笔记-{}]] 是一条未解析链接。\n\n",
        i % 13
    ));
    text.push_str(&format!("- [ ] 待办：整理第 {i} 篇\n"));
    text.push_str("- [x] 已完成：写一个段落\n\n");
    text.push_str(&format!("#topic-{topic}/子标签\n\n"));
    text.push_str("> 引用：慢就是流畅。\n");
    text
}

/// 搜索取 p95：跑多次，丢掉第一次（缓存预热），其余排序取 95 分位。
fn search_bench(index: &Index, runs: usize) -> f64 {
    let queries = [
        "写作",
        "tag:#topic-1 链接",
        "file:note-00",
        "待办",
        "索引 搜索",
    ];
    let mut samples: Vec<f64> = Vec::with_capacity(runs);
    for run in 0..runs {
        let query = queries[run % queries.len()];
        let start = Instant::now();
        let result = index.search(query, 500);
        let ms = elapsed(start);
        if run == 0 {
            eprintln!("搜索“{query}”：{} 处命中", result.total);
            continue;
        }
        samples.push(ms);
    }
    samples.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let position = (samples.len() as f64 * 0.95).ceil() as usize;
    samples
        .get(position.saturating_sub(1))
        .copied()
        .unwrap_or_default()
}

/// 单文件增量：改一行再 upsert，测量"监听事件 → 索引更新"的后端部分。
fn incremental(index: &mut Index, dir: &Path) -> Result<f64, String> {
    let rel = "folder-00/note-0000.md";
    let path = dir.join(rel);
    let mut text = std::fs::read_to_string(&path).map_err(|err| format!("读夹具失败：{err}"))?;
    text.push_str("\n增量更新的一行。\n");
    std::fs::write(&path, &text).map_err(|err| format!("写夹具失败：{err}"))?;

    let start = Instant::now();
    index.upsert(dir, rel).map_err(app_error)?;
    Ok(elapsed(start))
}
