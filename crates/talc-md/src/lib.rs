//! Markdown pipeline.
//!
//! Front matter is treated as text, never as a parsed structure: editing one
//! field rewrites only that scalar so comments, key order and quoting survive.

mod frontmatter;
mod render;

pub use frontmatter::{fields, list_value, set_field, split, FieldValue, FrontMatter};
pub use render::render;
