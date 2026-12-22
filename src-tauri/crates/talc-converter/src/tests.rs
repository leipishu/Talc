use super::*;
use std::io::Read;

#[test]
fn extension_follows_format() {
    assert_eq!(extension_of(ExportFormat::Html), "html");
    assert_eq!(extension_of(ExportFormat::Pdf), "pdf");
}

#[test]
fn target_replaces_extension() {
    let path = resolve_target("/tmp/note.md", ExportFormat::Html, None).expect("target");
    assert_eq!(path.to_string_lossy(), "/tmp/note.html");
}

fn request(text: &str, format: ExportFormat) -> ExportRequest {
    ExportRequest {
        path: "/tmp/note.md".into(),
        root: None,
        text: text.into(),
        format,
        options: ExportOptions::default(),
        assets: Vec::new(),
    }
}

#[test]
fn preview_reflects_layout_options() {
    let mut req = request("# 标题\n\n正文", ExportFormat::Html);
    req.options.line_height = 1.15;
    req.options.image_width = 60.0;
    let html = render_preview(&req).expect("preview");
    assert!(html.contains("--line: 1.93"));
    assert!(html.contains("--image-width: 60%"));
}

#[test]
fn html_diff_falls_back_to_red_green() {
    let html = render_preview(&request("```diff\n- old\n+ new\n```\n", ExportFormat::Html))
        .expect("preview");
    assert!(html.contains("color:#d70015"));
    assert!(html.contains("color:#3f8f4a"));
}

#[test]
fn html_code_lines_are_print_breakable() {
    let html =
        render_preview(&request("```ts\na\n\nb\n```\n", ExportFormat::Html)).expect("preview");
    assert!(html.contains("<pre class=\"code\">"));
    assert!(html.contains("<span style=\"display:block;break-inside:avoid\">a</span>"));
    assert!(html.contains("<span style=\"display:block;break-inside:avoid\"><br></span>"));
}

#[test]
fn docx_code_block_ignores_proof_and_keeps_app_color() {
    use std::io::Read;
    let text = "```toml\n[renderer]\nhtml = true\n```\n";
    let assets = vec![RenderedAsset {
        kind: "code:toml".into(),
        source: "[renderer]\nhtml = true".into(),
        svg: None,
        png: None,
        spans: Some(vec![
            vec![CodeSpan {
                text: "[renderer]".into(),
                color: Some("#3a6fd8".into()),
            }],
            vec![CodeSpan {
                text: "html = true".into(),
                color: Some("#b06f00".into()),
            }],
        ]),
        bytes: None,
    }];
    let mut req = request(text, ExportFormat::Docx);
    req.assets = assets;
    let parsed = parse::parse(&req.text, &req.assets);
    let mut warnings = Vec::new();
    let bytes = emit::docx::render(
        &parsed.doc,
        &req,
        &emit::print_theme(&req.options),
        &mut warnings,
    )
    .expect("docx");
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).expect("zip");
    let mut xml = String::new();
    archive
        .by_name("word/document.xml")
        .expect("document")
        .read_to_string(&mut xml)
        .expect("read");
    assert!(xml.contains("<w:noProof/>"));
    assert!(xml.contains("3A6FD8"));
    assert!(xml.contains("B06F00"));
    // 代码块行必须能跨页：既不能锁住整行，也不能把多行塞进一个段落
    assert!(!xml.contains("<w:cantSplit"));
    assert!(!xml.contains("<w:br"));
}

#[test]
fn html_callout_uses_octicon_and_containers_get_styles() {
    let text = "> [!NOTE]\n> 提示\n\n::: warning 当心\n内容\n:::\n";
    let html = render_preview(&request(text, ExportFormat::Html)).expect("preview");
    assert!(html.contains("class=\"octicon\""), "图标应为 Octicon SVG");
    assert!(html.contains("callout__title"), "提示块标题样式");
    assert!(html.contains("container container--warning"), "容器类");
    assert!(html.contains("当心"), "容器自定义标题");
    assert!(html.contains(".container__body"), "容器正文样式");
    assert!(
        html.contains("fill-rule=\"evenodd\""),
        "图标按 even-odd 镂空"
    );
    for cls in ["tip", "info", "warning", "danger", "details"] {
        assert!(
            html.contains(&format!(".container--{cls}")),
            "容器配色 {cls}"
        );
    }
}

#[test]
fn docx_callout_and_container_keep_editable_text_with_icon() {
    let text = "> [!TIP]\n> 提示正文\n\n::: info\n容器正文\n:::\n";
    let mut req = request(text, ExportFormat::Docx);
    req.options.labels.info = Some("信息".into());
    let parsed = parse::parse(&req.text, &req.assets);
    let mut warnings = Vec::new();
    let bytes = emit::docx::render(
        &parsed.doc,
        &req,
        &emit::print_theme(&req.options),
        &mut warnings,
    )
    .expect("docx");
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).expect("zip");
    let mut xml = String::new();
    archive
        .by_name("word/document.xml")
        .expect("document")
        .read_to_string(&mut xml)
        .expect("read");
    // 图标作为内联图片进入标题，标题与正文仍是 Word 可编辑文本
    assert!(xml.contains("<w:drawing>"), "标题应含 Octicon 图片");
    assert!(xml.contains("提示正文"), "提示块正文可编辑");
    assert!(xml.contains("信息"), "容器标题可编辑");
    assert!(xml.contains("容器正文"), "容器正文可编辑");
    // 图标 PNG 应内嵌进 word/media/
    let mut images = 0;
    for index in 0..archive.len() {
        let entry = archive.by_index(index).expect("entry");
        if entry.name().expect("name").starts_with("word/media/") {
            images += 1;
        }
    }
    assert!(images >= 1, "应内嵌图标 PNG");
}
