//! canvas 静态渲染的单元测试。SVG 期望值来自 `src/ext/sceneSvg.ts` 的实际输出。

use super::{prepare_canvases, render_canvas};

const SCRIPT_SVG: &str = "<svg class=\"ext-canvas__svg\" viewBox=\"0 0 568 248\" preserveAspectRatio=\"xMidYMid meet\" role=\"img\"><g data-color=\"accent\"><rect x=\"40\" y=\"40\" width=\"200\" height=\"100\" rx=\"10\" fill=\"#5e7a66\" fill-opacity=\"0.16\" stroke=\"#5e7a66\" stroke-width=\"1.6\"/><text x=\"140\" y=\"90\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\" text-anchor=\"middle\" dominant-baseline=\"middle\">写作</text></g><g data-color=\"accent\"><line x1=\"240\" y1=\"90\" x2=\"360\" y2=\"90\" fill=\"none\" stroke=\"#5e7a66\" stroke-width=\"1.8\"/><polygon points=\"360,90 350.9955289764732,94.3496553411123 350.9955289764732,85.6503446588877\" fill=\"#5e7a66\"/></g><g data-color=\"accent\"><ellipse cx=\"460\" cy=\"80\" rx=\"60\" ry=\"40\" fill=\"#5e7a66\" fill-opacity=\"0.16\" stroke=\"#5e7a66\" stroke-width=\"1.6\"/><text x=\"460\" y=\"80\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\" text-anchor=\"middle\" dominant-baseline=\"middle\">决策</text></g><g data-color=\"accent\"><text x=\"40\" y=\"200\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\">说明文字</text></g></svg>";

const JSON_SVG: &str = "<svg class=\"ext-canvas__svg\" viewBox=\"0 0 500 300\" preserveAspectRatio=\"xMidYMid meet\" role=\"img\"><g data-color=\"blue\"><rect x=\"10\" y=\"20\" width=\"100\" height=\"50\" rx=\"10\" fill=\"#6f9df0\" fill-opacity=\"0.16\" stroke=\"#6f9df0\" stroke-width=\"1.6\"/><text x=\"60\" y=\"45\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\" text-anchor=\"middle\" dominant-baseline=\"middle\">A&amp;B</text></g><g data-color=\"accent\"><line x1=\"110\" y1=\"45\" x2=\"200\" y2=\"45\" fill=\"none\" stroke=\"#5e7a66\" stroke-width=\"1.8\"/><polygon points=\"200,45 190.99552897647322,49.3496553411123 190.99552897647322,40.6503446588877\" fill=\"#5e7a66\"/></g><g data-color=\"accent\"><ellipse cx=\"240\" cy=\"50\" rx=\"40\" ry=\"30\" fill=\"#5e7a66\" fill-opacity=\"0.16\" stroke=\"#5e7a66\" stroke-width=\"1.6\"/><text x=\"240\" y=\"50\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\" text-anchor=\"middle\" dominant-baseline=\"middle\">选</text></g><g data-color=\"rose\"><text x=\"20\" y=\"120\" fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\">你好</text></g></svg>";

#[test]
fn script_matches_typescript() {
    let src = "rect 40 40 200 100 \"写作\"\narrow 240 90 360 90\nellipse 400 40 120 80 \"决策\"\ntext 40 200 \"说明文字\"";
    assert_eq!(render_canvas(src).as_deref(), Some(SCRIPT_SVG));
}

#[test]
fn json_matches_typescript() {
    let src = "{\"w\":500,\"h\":300,\"elements\":[{\"t\":\"rect\",\"x\":10,\"y\":20,\"w\":100,\"h\":50,\"text\":\"A&B\",\"color\":\"blue\"},{\"t\":\"arrow\",\"x\":110,\"y\":45,\"x2\":200,\"y2\":45},{\"t\":\"ellipse\",\"x\":200,\"y\":20,\"w\":80,\"h\":60,\"text\":\"选\"},{\"t\":\"text\",\"x\":20,\"y\":120,\"text\":\"你好\",\"color\":\"rose\"}]}";
    assert_eq!(render_canvas(src).as_deref(), Some(JSON_SVG));
}

#[test]
fn empty_scene_renders_shell() {
    let svg = render_canvas("").unwrap();
    assert!(svg.contains("viewBox=\"0 0 960 540\""));
}

#[test]
fn extracts_fenced_canvas() {
    let text = "前\n\n```canvas\nrect 0 0 100 50\n```\n\n```mermaid\ngraph TD\n```\n";
    let got = prepare_canvases(text);
    assert_eq!(got.len(), 1);
    assert!(got[0].svg.contains("ext-canvas__svg"));
}
