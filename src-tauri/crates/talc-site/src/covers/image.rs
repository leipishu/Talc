//! 图片尺寸：只读文件头，不解码整图。
//!
//! 封面工作台要显示宽高与 16:9 的贴合度，但为了几个数字把整张 4K 图解码
//! 一遍不值得，也不该为此引入图像库。PNG / JPEG / WebP / GIF 的尺寸都在
//! 文件头几十个字节里，读 64KB 就够；认不出的格式返回 `None`，界面显示未知。

use std::fs::File;
use std::io::Read;
use std::path::Path;

const HEAD_BYTES: usize = 64 * 1024;

fn u16_be(bytes: &[u8]) -> Option<u16> {
    let slice: [u8; 2] = bytes.get(..2)?.try_into().ok()?;
    Some(u16::from_be_bytes(slice))
}

fn u16_le(bytes: &[u8]) -> Option<u16> {
    let slice: [u8; 2] = bytes.get(..2)?.try_into().ok()?;
    Some(u16::from_le_bytes(slice))
}

fn u32_le(bytes: &[u8]) -> Option<u32> {
    let slice: [u8; 4] = bytes.get(..4)?.try_into().ok()?;
    Some(u32::from_le_bytes(slice))
}

fn png(buf: &[u8]) -> Option<(u32, u32)> {
    // 8 字节签名 + 4 长度 + 4 类型（IHDR）+ 宽高各 4 字节大端
    if buf.get(..8)? != [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] {
        return None;
    }
    if buf.get(12..16)? != b"IHDR" {
        return None;
    }
    let width = u32::from_be_bytes(buf.get(16..20)?.try_into().ok()?);
    let height = u32::from_be_bytes(buf.get(20..24)?.try_into().ok()?);
    Some((width, height))
}

fn gif(buf: &[u8]) -> Option<(u32, u32)> {
    if buf.get(..6)? != b"GIF87a" && buf.get(..6)? != b"GIF89a" {
        return None;
    }
    let width = u16_le(buf.get(6..8)?)? as u32;
    let height = u16_le(buf.get(8..10)?)? as u32;
    Some((width, height))
}

fn jpeg(buf: &[u8]) -> Option<(u32, u32)> {
    if buf.get(..2)? != [0xFF, 0xD8] {
        return None;
    }
    let mut index = 2usize;
    while index + 1 < buf.len() {
        if buf[index] != 0xFF {
            index += 1;
            continue;
        }
        // 跳过填充的 0xFF
        let mut marker = buf[index + 1];
        while marker == 0xFF {
            index += 1;
            marker = *buf.get(index + 1)?;
        }
        index += 2;
        // 无载荷的标记
        if marker == 0x01 || (0xD0..=0xD9).contains(&marker) {
            continue;
        }
        let length = u16_be(buf.get(index..index + 2)?)? as usize;
        if length < 2 {
            return None;
        }
        let is_sof = matches!(
            marker,
            0xC0..=0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF
        );
        if is_sof {
            // 长度(2) + 精度(1) + 高(2) + 宽(2)
            let height = u16_be(buf.get(index + 3..index + 5)?)? as u32;
            let width = u16_be(buf.get(index + 5..index + 7)?)? as u32;
            return Some((width, height));
        }
        index += length;
    }
    None
}

fn webp(buf: &[u8]) -> Option<(u32, u32)> {
    if buf.get(..4)? != b"RIFF" || buf.get(8..12)? != b"WEBP" {
        return None;
    }
    match buf.get(12..16)? {
        b"VP8 " => {
            // 关键帧起始码 9D 01 2A 之后是 14 位宽高
            if buf.get(23..26)? != [0x9D, 0x01, 0x2A] {
                return None;
            }
            let width = (u16_le(buf.get(26..28)?)? & 0x3FFF) as u32;
            let height = (u16_le(buf.get(28..30)?)? & 0x3FFF) as u32;
            Some((width, height))
        }
        b"VP8L" => {
            if *buf.get(20)? != 0x2F {
                return None;
            }
            let bits = u32_le(buf.get(21..25)?)?;
            let width = (bits & 0x3FFF) + 1;
            let height = ((bits >> 14) & 0x3FFF) + 1;
            Some((width, height))
        }
        b"VP8X" => {
            let w = buf.get(24..27)?;
            let h = buf.get(27..30)?;
            let width = (w[0] as u32 | (w[1] as u32) << 8 | (w[2] as u32) << 16) + 1;
            let height = (h[0] as u32 | (h[1] as u32) << 8 | (h[2] as u32) << 16) + 1;
            Some((width, height))
        }
        _ => None,
    }
}

/// 读文件头解析宽高。文件不存在、格式不认识或头被截断都返回 `None`。
pub(crate) fn size(path: &Path) -> Option<(u32, u32)> {
    let mut file = File::open(path).ok()?;
    let mut buf = vec![0u8; HEAD_BYTES];
    let read = file.read(&mut buf).ok()?;
    let buf = &buf[..read];
    png(buf)
        .or_else(|| jpeg(buf))
        .or_else(|| webp(buf))
        .or_else(|| gif(buf))
}
