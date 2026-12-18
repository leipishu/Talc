//! canvas 场景的解析：JSON 与行式写法，移植自 `src/ext/scene.ts`。
//! 只保留静态渲染需要的字段；交互态的选择框与手柄由前端负责。

use serde_json::Value;

pub(crate) const PALETTE: [(&str, &str); 6] = [
    ("accent", "#5e7a66"),
    ("blue", "#6f9df0"),
    ("amber", "#d9a441"),
    ("rose", "#d9708a"),
    ("green", "#4f9d6b"),
    ("violet", "#8f7bd8"),
];
const MAX_ELEMENTS: usize = 240;

#[derive(Debug, Clone)]
pub(crate) struct Element {
    pub(crate) shape: String,
    pub(crate) x: f64,
    pub(crate) y: f64,
    pub(crate) w: f64,
    pub(crate) h: f64,
    pub(crate) x2: f64,
    pub(crate) y2: f64,
    pub(crate) text: String,
    pub(crate) color: String,
}

impl Element {
    fn new(shape: &str) -> Self {
        Self {
            shape: shape.to_string(),
            x: 0.0,
            y: 0.0,
            w: 160.0,
            h: 90.0,
            x2: 120.0,
            y2: 0.0,
            text: String::new(),
            color: String::new(),
        }
    }
}

pub(crate) struct Scene {
    pub(crate) w: f64,
    pub(crate) h: f64,
    pub(crate) elements: Vec<Element>,
}

fn number(value: &Value, fallback: f64) -> f64 {
    match value {
        Value::Number(n) => n.as_f64().filter(|v| v.is_finite()).unwrap_or(fallback),
        _ => fallback,
    }
}

fn text(value: &Value) -> String {
    match value {
        Value::String(s) if !s.is_empty() => s.chars().take(200).collect(),
        _ => String::new(),
    }
}

fn shape_of(value: &Value) -> Option<&str> {
    let shape = value.as_str()?;
    match shape {
        "rect" | "ellipse" | "arrow" | "text" => Some(shape),
        _ => None,
    }
}

fn from_json(raw: &str) -> Option<Scene> {
    let parsed: Value = serde_json::from_str(raw).ok()?;
    let object = parsed.as_object()?;
    let mut elements = Vec::new();
    if let Some(items) = object.get("elements").and_then(Value::as_array) {
        for item in items {
            let Some(shape) = item.get("t").and_then(shape_of) else {
                continue;
            };
            let mut element = Element::new(shape);
            element.x = number(&item.get("x").cloned().unwrap_or(Value::Null), 0.0);
            element.y = number(&item.get("y").cloned().unwrap_or(Value::Null), 0.0);
            element.color = text(&item.get("color").cloned().unwrap_or(Value::Null));
            element.text = text(&item.get("text").cloned().unwrap_or(Value::Null));
            if shape == "text" {
                element.w = 0.0;
                element.h = 0.0;
            }
            if shape == "rect" || shape == "ellipse" {
                element.w = number(&item.get("w").cloned().unwrap_or(Value::Null), 160.0).max(8.0);
                element.h = number(&item.get("h").cloned().unwrap_or(Value::Null), 90.0).max(8.0);
            }
            if shape == "arrow" {
                element.x2 = number(
                    &item.get("x2").cloned().unwrap_or(Value::Null),
                    element.x + 120.0,
                );
                element.y2 = number(&item.get("y2").cloned().unwrap_or(Value::Null), element.y);
            }
            elements.push(element);
        }
    }
    elements.truncate(MAX_ELEMENTS);
    Some(Scene {
        w: number(&object.get("w").cloned().unwrap_or(Value::Null), 960.0).max(240.0),
        h: number(&object.get("h").cloned().unwrap_or(Value::Null), 540.0).max(160.0),
        elements,
    })
}

fn is_color(token: &str) -> bool {
    PALETTE.iter().any(|(name, _)| *name == token)
}

fn words(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = line.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index].is_ascii_whitespace() {
            index += 1;
            continue;
        }
        if bytes[index] == b'"' {
            if let Some(end) = line[index + 1..].find('"') {
                out.push(line[index + 1..index + 1 + end].to_string());
                index += end + 2;
                continue;
            }
        }
        let start = index;
        while index < bytes.len() && !bytes[index].is_ascii_whitespace() {
            index += 1;
        }
        out.push(line[start..index].to_string());
    }
    out
}

fn js_number(token: &str) -> Option<f64> {
    token.parse::<f64>().ok().filter(|value| value.is_finite())
}

fn script_element(line: &str) -> Option<Element> {
    let mut parts = line.splitn(2, char::is_whitespace);
    let shape = parts.next()?.to_ascii_lowercase();
    if !matches!(shape.as_str(), "rect" | "ellipse" | "arrow" | "text") {
        return None;
    }
    let rest = parts.next()?;
    let tokens = words(rest);
    let a = js_number(tokens.first().map(String::as_str).unwrap_or(""))?;
    let b = js_number(tokens.get(1).map(String::as_str).unwrap_or(""))?;
    let color = tokens
        .iter()
        .find(|token| is_color(token))
        .cloned()
        .unwrap_or_default();
    let label = tokens
        .iter()
        .find(|token| js_number(token).is_none() && !is_color(token))
        .cloned()
        .unwrap_or_default();

    let mut element = Element::new(&shape);
    element.x = a;
    element.y = b;
    element.color = color;
    element.text = label;
    if shape == "arrow" {
        element.x2 =
            js_number(tokens.get(2).map(String::as_str).unwrap_or("")).unwrap_or(a + 120.0);
        element.y2 = js_number(tokens.get(3).map(String::as_str).unwrap_or("")).unwrap_or(b);
    } else if shape == "text" {
        // TS 的 parseElement 不给 text 设 w/h，自动外扩时按 0 计
        element.w = 0.0;
        element.h = 0.0;
    } else {
        element.w = js_number(tokens.get(2).map(String::as_str).unwrap_or(""))
            .unwrap_or(0.0)
            .max(8.0);
        element.h = js_number(tokens.get(3).map(String::as_str).unwrap_or(""))
            .unwrap_or(0.0)
            .max(8.0);
    }
    Some(element)
}

fn from_script(src: &str) -> Option<Scene> {
    let mut elements = Vec::new();
    for line in src.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some(element) = script_element(trimmed) {
            elements.push(element);
        }
    }
    if elements.is_empty() {
        return None;
    }
    let mut right: f64 = 0.0;
    let mut bottom: f64 = 0.0;
    for element in &elements {
        if element.shape == "arrow" {
            right = right.max(element.x.max(element.x2));
            bottom = bottom.max(element.y.max(element.y2));
        } else {
            right = right.max(element.x + element.w);
            bottom = bottom.max(element.y + element.h);
        }
    }
    elements.truncate(MAX_ELEMENTS);
    Some(Scene {
        w: (right.ceil() + 48.0).max(320.0),
        h: (bottom.ceil() + 48.0).max(200.0),
        elements,
    })
}

pub(crate) fn parse_scene(src: &str) -> Option<Scene> {
    let trimmed = src.trim();
    if trimmed.is_empty() {
        return Some(Scene {
            w: 960.0,
            h: 540.0,
            elements: Vec::new(),
        });
    }
    if trimmed.starts_with('{') {
        from_json(trimmed)
    } else {
        from_script(trimmed)
    }
}
