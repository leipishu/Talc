//! JSON 配置的读：整份解析，不猜。
//!
//! YAML / TOML 走逐行读值，是因为它们的结构与注释无法可靠地重新序列化；
//! JSON 没有这个问题：标准库能一次解析出真正的类型，缩进与单行写法都不影响。
//! 所以 JSON 的顶层键与值都从解析结果来，行级补丁仍然只改命中的那一行。

use serde_json::Value as Json;

use super::value::{read_at, Found, Value};

/// 摘要里最多列几个子键，与逐行读值保持同一个上限。
const MAX_KEYS: usize = 6;

/// 一份配置最多展开多少张卡片。再多就交给代码编辑器：
/// 卡片是给「改几个值」用的，不是给整份数据做表格。
const MAX_PATHS: usize = 200;

/// 顶层键。不是对象（数组、标量、带注释的 JSONC）就给空表——不猜。
pub(crate) fn top_keys(text: &str) -> Vec<String> {
    match serde_json::from_str::<Json>(text) {
        Ok(Json::Object(map)) => map.keys().cloned().collect(),
        _ => Vec::new(),
    }
}

/// 顶层键在文件里的顺序。JSON 对象在 `serde_json` 里是按名字排序的，
/// 直接展开会让 `copy` 排在 `profile` 前面——用户先看到一屏文案而不是站点信息。
///
/// 只用于缩进写法的 JSON：找缩进最浅的键行。单行 JSON 返回空表，
/// 调用方退回排序后的键。
fn ordered_top_keys(text: &str) -> Vec<String> {
    let mut best: Option<usize> = None;
    let mut keys: Vec<String> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim_start();
        if !trimmed.starts_with('"') {
            continue;
        }
        let Some(end) = trimmed.find("\":") else {
            continue;
        };
        let indent = line.len() - trimmed.len();
        // 顶层的键至少缩进一层；缩进 0 的是文件本身
        if indent == 0 {
            continue;
        }
        let key = trimmed[1..end].to_string();
        match best {
            None => {
                best = Some(indent);
                keys.push(key);
            }
            Some(at) if indent < at => {
                best = Some(indent);
                keys.clear();
                keys.push(key);
            }
            Some(at) if indent == at => keys.push(key),
            _ => {}
        }
    }
    keys
}

/// 展开成卡片用的点分路径：对象往下走，标量、标量数组、对象数组各占一张卡。
///
/// 自定义站点的 JSON 往往是一层套一层（`profile.name`、`copy.nav.home`）；
/// 只列顶层键的话，卡片全是「分组」，一个都改不了。这里把叶子展开，
/// 父对象本身不再出卡片，避免同一块内容出现两次。
pub(crate) fn paths(text: &str) -> Vec<String> {
    let Ok(Json::Object(map)) = serde_json::from_str::<Json>(text) else {
        return Vec::new();
    };
    let mut keys = ordered_top_keys(text);
    // 单行 JSON 或解析漏掉的键：按名字补在后面，不能凭空丢卡片
    for key in map.keys() {
        if !keys.contains(key) {
            keys.push(key.clone());
        }
    }

    let mut out = Vec::new();
    for key in keys {
        let Some(value) = map.get(&key) else {
            continue;
        };
        walk(key, value, &mut out);
        if out.len() >= MAX_PATHS {
            break;
        }
    }
    out.truncate(MAX_PATHS);
    out
}

fn walk(path: String, value: &Json, out: &mut Vec<String>) {
    if out.len() >= MAX_PATHS {
        return;
    }
    match value {
        Json::Object(map) if !map.is_empty() => {
            let before = out.len();
            for (key, child) in map {
                // 点分路径表达不了带点的键：留给代码编辑器
                if key.contains('.') {
                    continue;
                }
                walk(format!("{path}.{key}"), child, out);
            }
            // 子键全被跳过（都带点）：父对象仍然给一张分组卡片
            if out.len() == before {
                out.push(path);
            }
        }
        _ => out.push(path),
    }
}

/// 标量值转成界面上显示的一段文字。
fn scalar(value: &Json) -> Option<String> {
    match value {
        Json::String(text) => Some(text.clone()),
        Json::Number(number) => Some(number.to_string()),
        Json::Bool(flag) => Some(flag.to_string()),
        Json::Null => Some("null".to_string()),
        _ => None,
    }
}

/// 按点分路径读一个键。对象只给子键摘要；数组只有全是标量时才算「一行能改的值」。
///
/// 先按**字面键名**取：JSON 的键可以带点（`"og.image"`），不能一律当路径拆。
/// 取不到再按点分路径往下走，`params.author` 这类嵌套仍然可读。
pub(crate) fn read(text: &str, key: &str) -> Option<Found> {
    let root: Json = serde_json::from_str(text).ok()?;
    let cursor = match root.get(key) {
        Some(value) => value,
        None => {
            let mut cursor = &root;
            for part in key.split('.') {
                cursor = cursor.get(part)?;
            }
            cursor
        }
    };

    match cursor {
        Json::Object(map) => Some(Found::block(map.keys().take(MAX_KEYS).cloned().collect())),
        Json::Array(items) => {
            let scalars: Option<Vec<String>> = items.iter().map(scalar).collect();
            match scalars {
                Some(items) if items.is_empty() => {
                    Some(Found::inline(Value::List("[]".to_string())))
                }
                Some(items) => Some(Found::inline(Value::List(items.join("、")))),
                // 数组里放对象：拆成 `a、b` 再拼回去必然写坏，按结构处理
                None => Some(Found {
                    value: Value::Map(Vec::new()),
                    inline: false,
                }),
            }
        }
        other => scalar(other).map(|text| Found::inline(Value::Scalar(text))),
    }
}

/// 行级补丁只认「键独占一行」的写法：单行 JSON 能读，但不给输入框。
///
/// 补丁按字节定位值，一行里塞着整份配置时它找不到边界；与其让用户敲完回车
/// 才看到「文件里找不到这个键」，不如一开始就说清楚。能否定位交给
/// `value::read_at` 判断——它与 `patch::locate` 看的是同一份行结构。
pub(crate) fn patchable(text: &str, key: &str) -> bool {
    read_at(text, key)
        .map(|found| found.inline)
        .unwrap_or(false)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const PRETTY: &str = "{\n  \"title\": \"我的站点\",\n  \"keywords\": [\"写作\", \"代码\"],\n  \"nav\": [{ \"text\": \"指南\" }],\n  \"params\": {\n    \"author\": \"雷劈树\"\n  }\n}\n";

    #[test]
    fn lists_top_level_keys() {
        let mut keys = top_keys(PRETTY);
        keys.sort();
        assert_eq!(keys, ["keywords", "nav", "params", "title"]);
    }

    #[test]
    fn reads_scalars_lists_and_blocks() {
        assert_eq!(
            read(PRETTY, "title").map(|found| found.value),
            Some(Value::Scalar("我的站点".to_string()))
        );
        assert_eq!(
            read(PRETTY, "keywords").map(|found| found.value),
            Some(Value::List("写作、代码".to_string()))
        );
        assert_eq!(
            read(PRETTY, "params.author").map(|found| found.value),
            Some(Value::Scalar("雷劈树".to_string()))
        );
        assert_eq!(
            read(PRETTY, "nav").map(|found| found.value),
            Some(Value::Map(Vec::new()))
        );
        assert!(read(PRETTY, "missing").is_none());
    }

    #[test]
    fn single_line_json_is_readable_but_not_patchable() {
        let text = "{\"title\": \"x\", \"port\": 8080}";
        assert_eq!(top_keys(text), ["port", "title"]);
        assert_eq!(
            read(text, "port").map(|found| found.value),
            Some(Value::Scalar("8080".to_string()))
        );
        assert!(!patchable(text, "title"));
    }

    #[test]
    fn pretty_json_is_patchable() {
        assert!(patchable(PRETTY, "title"));
        assert!(patchable(PRETTY, "params.author"));
        assert!(!patchable(PRETTY, "missing"));
    }

    /// JSON 的键可以带点：先按字面键名取，再按路径拆。
    #[test]
    fn literal_keys_win_over_paths() {
        let text = "{\n  \"og.image\": \"cover.png\"\n}\n";
        assert_eq!(
            read(text, "og.image").map(|found| found.value),
            Some(Value::Scalar("cover.png".to_string()))
        );
        assert!(!patchable(text, "og.image"));
    }

    #[test]
    fn invalid_json_has_no_keys() {
        assert!(top_keys("{\n  // 注释\n  \"title\": \"x\"\n}").is_empty());
    }

    /// 嵌套对象展开成叶子路径；顺序跟文件一致，对象数组与空对象各占一张分组卡片。
    #[test]
    fn flattens_nested_objects_into_paths() {
        let text = "{\n  \"profile\": {\n    \"name\": \"x\",\n    \"avatar\": \"a.png\"\n  },\n  \"copy\": {\n    \"nav\": {\n      \"home\": \"首页\"\n    }\n  },\n  \"social\": [{ \"id\": \"github\" }],\n  \"empty\": {}\n}\n";
        assert_eq!(
            paths(text),
            [
                "profile.avatar",
                "profile.name",
                "copy.nav.home",
                "social",
                "empty"
            ]
        );
    }
}
