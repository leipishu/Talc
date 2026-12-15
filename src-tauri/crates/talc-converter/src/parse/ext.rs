//! 围栏语言 → 扩展块。与 `src/ext/blockSource.ts` 的别名表保持同一口径：
//! 两边认的语言集合必须一致，否则预览里是图、导出里是代码块。

use crate::api::RenderedAsset;
use crate::ir::DiagramKind;

pub enum Ext {
    Math,
    Diagram(DiagramKind),
}

pub fn classify(lang: Option<&str>) -> Option<Ext> {
    match lang? {
        "math" | "latex" | "katex" | "tex" => Some(Ext::Math),
        "mermaid" | "mmd" => Some(Ext::Diagram(DiagramKind::Mermaid)),
        "canvas" | "whiteboard" => Some(Ext::Diagram(DiagramKind::Canvas)),
        _ => None,
    }
}

/// 取前端预渲染的 SVG。按「种类 + 原文」配对，不引入哈希——
/// 两边各算一次哈希是白送一个"导出的图和预览里的图不是同一张"的机会。
pub fn asset(assets: &[RenderedAsset], kind: &str, source: &str) -> Option<String> {
    let needle = source.trim();
    assets
        .iter()
        .find(|item| item.kind == kind && item.source.trim() == needle)
        .and_then(|item| item.svg.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aliases_match_the_editor() {
        assert!(matches!(classify(Some("latex")), Some(Ext::Math)));
        assert!(matches!(
            classify(Some("mmd")),
            Some(Ext::Diagram(DiagramKind::Mermaid))
        ));
        assert!(matches!(
            classify(Some("whiteboard")),
            Some(Ext::Diagram(DiagramKind::Canvas))
        ));
        assert!(classify(Some("rust")).is_none());
        assert!(classify(None).is_none());
    }
}
