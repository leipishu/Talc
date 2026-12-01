"""Build design/icons/wordmark.html preview from _trace2.json (the traced path)."""
import json

d = json.load(open(r"D:\Kimi\code\Talc\design\icons\_trace2.json", encoding="utf-8"))
W, H, P = d["w"], d["h"], d["d"]

STONE = (
    '<path d="M3.2 12 6.8 5.2 14.2 2.8 13 10.4Z" fill="currentColor"/>'
    '<path d="M14.2 2.8 20.2 5.6 21 13 13 10.4Z" fill="currentColor" opacity=".7"/>'
    '<path d="M3.2 12 13 10.4 21 13 16.8 20 9.2 21 4 17.2Z" fill="currentColor" opacity=".45"/>'
)


def wm(width, color):
    return (
        f'<div class="wm" style="width:{width}px;color:{color}">'
        f'<svg viewBox="0 0 {W} {H}" style="display:block;width:100%">'
        f'<path fill="currentColor" fill-rule="evenodd" d="{P}"/></svg></div>'
    )


html = f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>Talc 字样 · 描线版</title>
<style>
*{{box-sizing:border-box}}
body{{margin:0;padding:26px;font-family:-apple-system,"Segoe UI","PingFang SC",sans-serif;background:#141416;color:#f5f5f7}}
h2{{margin:0 0 4px;font-size:12.5px;font-weight:600}}
p{{margin:0 0 18px;font-size:11px;color:#7d7d82;line-height:1.6}}
.row{{display:flex;gap:28px;align-items:center;flex-wrap:wrap;padding:18px 22px;margin-bottom:10px;border-radius:12px;background:#1d1d20}}
.row.light{{background:#f2f2f4;color:#16161a}}
.row.sepia{{background:#f3ebda;color:#2a2318}}
.cell{{display:flex;flex-direction:column;align-items:center;gap:8px}}
.cell span{{font-size:9.5px;color:#6e6e73;letter-spacing:.02em}}
.row.light .cell span{{color:#98989d}}
.tag{{font-size:10px;color:#6e6e73;margin:-2px 0 6px}}
.chrome{{display:flex;align-items:center;gap:8px;height:46px;padding:0 13px;border-radius:9px;background:#1f1f22;width:340px}}
.chrome.l{{background:#ececee}}
.chrome .ttl{{font-size:11.5px;color:#8a8a8f}}
.chrome.l .ttl{{color:#98989d}}
</style></head><body>
<h2>Talc · 字样（参考图描线）</h2>
<p>由参考图轮廓提取 → 曲线拟合。单色 currentColor，跟随主题。</p>

<div class="row">
  <div class="cell">{wm(340, '#f5f5f7')}<span>340</span></div>
  <div class="cell">{wm(128, '#f5f5f7')}<span>128</span></div>
  <div class="cell">{wm(64, '#f5f5f7')}<span>64</span></div>
  <div class="cell">{wm(40, '#f5f5f7')}<span>40</span></div>
  <div class="cell">{wm(26, '#f5f5f7')}<span>26</span></div>
</div>

<div class="tag">标题栏真机尺寸</div>
<div class="row">
  <div class="cell"><div class="chrome">
    <svg width="18" height="18" viewBox="0 0 24 24" style="color:#c8dcc6">{STONE}</svg>
    {wm(46, '#f5f5f7')}<span class="ttl">未命名.md</span></div><span>深色</span></div>
  <div class="cell"><div class="chrome l">
    <svg width="18" height="18" viewBox="0 0 24 24" style="color:#5e7a66">{STONE}</svg>
    {wm(46, '#16161a')}<span class="ttl">未命名.md</span></div><span>浅色</span></div>
</div>

<div class="tag">宣传尺寸</div>
<div class="row light">{wm(440, '#16161a')}</div>
<div class="row sepia">{wm(440, '#2a2318')}</div>
</body></html>"""

open(r"D:\Kimi\code\Talc\design\icons\wordmark.html", "w", encoding="utf-8").write(html)
print("html rebuilt", len(html), "bytes")
