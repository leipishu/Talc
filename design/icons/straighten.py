"""Straighten the traced wordmark: rotate the path so the baseline is level,
then re-emit a tight viewBox.

usage: python straighten.py <angle_deg>   (positive = clockwise)
"""
import json
import math
import re
import sys

SRC = r"D:\Kimi\code\Talc\design\icons\_trace.json"
DST = r"D:\Kimi\code\Talc\design\icons\_trace2.json"


def fmt(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def parse(d):
    """-> list of ('M'|'C'|'Z', [ (x,y), ... ])"""
    out = []
    for m in re.finditer(r"([MCZ])([^MCZ]*)", d):
        cmd, body = m.group(1), m.group(2)
        nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", body)]
        pts = [(nums[i], nums[i + 1]) for i in range(0, len(nums) - 1, 2)]
        out.append((cmd, pts))
    return out


def transform(segs, cx, cy, ang):
    c, s = math.cos(ang), math.sin(ang)
    res = []
    for cmd, pts in segs:
        np_ = [((x - cx) * c - (y - cy) * s + cx, (x - cx) * s + (y - cy) * c + cy) for x, y in pts]
        res.append((cmd, np_))
    return res


def bbox_sampled(segs, steps=14):
    xs, ys = [], []
    cur = None
    for cmd, pts in segs:
        if cmd == "M":
            cur = pts[0]
            xs.append(cur[0]); ys.append(cur[1])
        elif cmd == "C":
            p0 = cur
            p1, p2, p3 = pts
            for i in range(steps + 1):
                t = i / steps
                u = 1 - t
                x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
                y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
                xs.append(x); ys.append(y)
            cur = p3
    return min(xs), min(ys), max(xs), max(ys)


def emit(segs, dx, dy):
    parts = []
    for cmd, pts in segs:
        if cmd == "Z":
            parts.append("Z")
        elif cmd == "M":
            x, y = pts[0]
            parts.append(f"M{fmt(x + dx)} {fmt(y + dy)}")
        else:
            s = "C" + " ".join(f"{fmt(x + dx)} {fmt(y + dy)}" for x, y in pts)
            parts.append(s)
    return "".join(parts)


def main():
    deg = float(sys.argv[1]) if len(sys.argv) > 1 else 4.2
    d = json.load(open(SRC, encoding="utf-8"))
    segs = parse(d["d"])
    x0, y0, x1, y1 = bbox_sampled(segs)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    segs = transform(segs, cx, cy, math.radians(deg))
    x0, y0, x1, y1 = bbox_sampled(segs)
    pad = 2.0
    path = emit(segs, -x0 + pad, -y0 + pad)
    data = {
        "w": round(x1 - x0 + pad * 2, 2),
        "h": round(y1 - y0 + pad * 2, 2),
        "d": path,
        "angle": deg,
    }
    json.dump(data, open(DST, "w", encoding="utf-8"))
    print(f"angle={deg} viewBox 0 0 {data['w']} {data['h']} chars={len(path)}")


if __name__ == "__main__":
    main()
