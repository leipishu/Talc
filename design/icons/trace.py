"""Trace the reference wordmark raster into a smooth SVG path.

marching squares -> closed contours -> Douglas-Peucker -> Catmull-Rom to cubic Bezier
"""
import json
import math
import sys

from PIL import Image
import numpy as np

SRC = r"C:\Users\kimip\.workbuddy-ai\clipboard-images\clipboard-2026-12-01T12-52-42-262Z-75a1ac34.jpg"
OUT_JSON = r"D:\Kimi\code\Talc\design\icons\_trace.json"

LEVEL = 190.0


def load_field(path):
    im = Image.open(path).convert("L")
    # light blur to kill jpeg speckle, keeps edges in place
    from PIL import ImageFilter

    im = im.filter(ImageFilter.GaussianBlur(1.7))
    # median kills the thin light seam where two brush strokes overlap in the source
    im = im.filter(ImageFilter.MedianFilter(5))
    g = np.asarray(im, dtype=np.float64)
    return g


# --- manual cuts: (x, y, radius) painted to background so two strokes separate
CUTS = []
# line cuts: (x1, y1, x2, y2, width) painted to background
LINE_CUTS = [(538.0, 81.0, 510.0, 96.5, 6.0)]


def apply_cuts(g, cuts, lines=()):
    h, w = g.shape
    yy, xx = np.mgrid[0:h, 0:w]
    for cx, cy, r in cuts:
        g[(xx - cx) ** 2 + (yy - cy) ** 2 <= r * r] = 255.0
    for x1, y1, x2, y2, wid in lines:
        dx, dy = x2 - x1, y2 - y1
        L2 = dx * dx + dy * dy or 1e-9
        t = ((xx - x1) * dx + (yy - y1) * dy) / L2
        t = np.clip(t, 0.0, 1.0)
        px, py = x1 + t * dx, y1 + t * dy
        g[(xx - px) ** 2 + (yy - py) ** 2 <= (wid / 2) ** 2] = 255.0
    return g


def interp(p, q, level):
    a, b = p[2], q[2]
    if abs(b - a) < 1e-9:
        t = 0.5
    else:
        t = (level - a) / (b - a)
        t = min(1.0, max(0.0, t))
    return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)


def marching_squares(g, level):
    h, w = g.shape
    segs = []
    for y in range(h - 1):
        row0 = g[y]
        row1 = g[y + 1]
        for x in range(w - 1):
            a = row0[x]
            b = row0[x + 1]
            c = row1[x + 1]
            d = row1[x]
            idx = 0
            if a < level: idx |= 1
            if b < level: idx |= 2
            if c < level: idx |= 4
            if d < level: idx |= 8
            if idx == 0 or idx == 15:
                continue
            A = (x, y, a)
            B = (x + 1, y, b)
            C = (x + 1, y + 1, c)
            D = (x, y + 1, d)
            top = interp(A, B, level)
            right = interp(B, C, level)
            bottom = interp(D, C, level)
            left = interp(A, D, level)
            if idx == 1:   segs.append((left, top))
            elif idx == 2: segs.append((top, right))
            elif idx == 3: segs.append((left, right))
            elif idx == 4: segs.append((right, bottom))
            elif idx == 5: segs.append((left, top)); segs.append((right, bottom))
            elif idx == 6: segs.append((top, bottom))
            elif idx == 7: segs.append((left, bottom))
            elif idx == 8: segs.append((bottom, left))
            elif idx == 9: segs.append((top, bottom))
            elif idx == 10: segs.append((top, right)); segs.append((bottom, left))
            elif idx == 11: segs.append((right, bottom))
            elif idx == 12: segs.append((right, left))
            elif idx == 13: segs.append((top, right))
            elif idx == 14: segs.append((left, top))
    return segs


def key(p):
    return (round(p[0] * 1000), round(p[1] * 1000))


def chain(segs):
    """Link marching-squares segments into closed loops.

    Segments are undirected (the case table does not guarantee consistent
    winding), so walk an adjacency graph and pick the straightest continuation
    whenever several edges meet at one point.
    """
    from collections import defaultdict

    adj = defaultdict(list)
    for i, (p, q) in enumerate(segs):
        adj[key(p)].append((i, q))
        adj[key(q)].append((i, p))

    used = [False] * len(segs)
    loops = []
    for i in range(len(segs)):
        if used[i]:
            continue
        p, q = segs[i]
        used[i] = True
        loop = [p, q]
        start_k = key(p)
        cur = q
        cur_dir = (q[0] - p[0], q[1] - p[1])
        while True:
            if key(cur) == start_k and len(loop) > 3:
                break
            cand = [(j, o) for (j, o) in adj[key(cur)] if not used[j]]
            if not cand:
                break
            if len(cand) == 1:
                j, other = cand[0]
            else:
                cd = math.hypot(*cur_dir) + 1e-12
                best, best_s = cand[0], -2.0
                for j2, o2 in cand:
                    d = (o2[0] - cur[0], o2[1] - cur[1])
                    dn = math.hypot(*d) + 1e-12
                    s = (cur_dir[0] * d[0] + cur_dir[1] * d[1]) / (dn * cd)
                    if s > best_s:
                        best_s, best = s, (j2, o2)
                j, other = best
            used[j] = True
            loop.append(cur)
            cur_dir = (other[0] - cur[0], other[1] - cur[1])
            cur = other
        if len(loop) >= 8:
            loops.append(loop)
    return loops


def dp(points, eps):
    if len(points) < 3:
        return points
    # closed polyline: split at farthest pair for stability
    p0 = points[0]
    idx = max(range(len(points)), key=lambda i: (points[i][0] - p0[0]) ** 2 + (points[i][1] - p0[1]) ** 2)
    a = points[: idx + 1]
    b = points[idx:] + [points[0]]
    return _dp_open(a, eps)[:-1] + _dp_open(b, eps)[:-1]


def _dp_open(pts, eps):
    if len(pts) < 3:
        return pts
    x0, y0 = pts[0]
    x1, y1 = pts[-1]
    dx, dy = x1 - x0, y1 - y0
    norm = math.hypot(dx, dy)
    best_i, best_d = 0, -1.0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        if norm < 1e-9:
            d = math.hypot(px - x0, py - y0)
        else:
            d = abs(dy * px - dx * py + x1 * y0 - y1 * x0) / norm
        if d > best_d:
            best_i, best_d = i, d
    if best_d > eps:
        left = _dp_open(pts[: best_i + 1], eps)
        right = _dp_open(pts[best_i:], eps)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def fmt(v):
    s = f"{v:.2f}"
    s = s.rstrip("0").rstrip(".")
    return s if s not in ("-0", "") else "0"


def laplacian(pts, k=0.42, iters=8):
    """Smooth a closed polyline. Removes trace wobble while keeping the shape."""
    n = len(pts)
    if n < 5:
        return pts
    cur = list(pts)
    for _ in range(iters):
        nxt = []
        for i in range(n):
            ax, ay = cur[i - 1]
            bx, by = cur[i]
            cx, cy = cur[(i + 1) % n]
            nxt.append((bx + k * ((ax + cx) / 2 - bx), by + k * ((ay + cy) / 2 - by)))
        cur = nxt
    return cur


def resample(pts, count):
    """Uniform arc-length resampling so bezier tangents stay even."""
    n = len(pts)
    seg = []
    total = 0.0
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        d = math.hypot(x1 - x0, y1 - y0)
        seg.append(d)
        total += d
    if total < 1e-9:
        return pts
    step = total / count
    out = []
    acc = 0.0
    i = 0
    for k in range(count):
        target = k * step
        while acc + seg[i] < target and i < n - 1:
            acc += seg[i]
            i += 1
        t = (target - acc) / seg[i] if seg[i] > 1e-12 else 0.0
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
    return out


def smooth_path(pts, tension=1.0):
    """Closed smooth cubic through pts using chord-weighted tangents (C1, no overshoot)."""
    n = len(pts)
    tan = []
    for i in range(n):
        px, py = pts[i - 1]
        x, y = pts[i]
        nx, ny = pts[(i + 1) % n]
        dp = (x - px, y - py)
        dn = (nx - x, ny - y)
        lp = math.hypot(*dp) + 1e-12
        ln = math.hypot(*dn) + 1e-12
        tx = dp[0] / lp + dn[0] / ln
        ty = dp[1] / lp + dn[1] / ln
        tl = math.hypot(tx, ty) + 1e-12
        tan.append((tx / tl, ty / tl))
    d = [f"M{fmt(pts[0][0])} {fmt(pts[0][1])}"]
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        L = math.hypot(x1 - x0, y1 - y0)
        c1 = (x0 + tan[i][0] * L / 3 * tension, y0 + tan[i][1] * L / 3 * tension)
        c2 = (x1 - tan[(i + 1) % n][0] * L / 3 * tension, y1 - tan[(i + 1) % n][1] * L / 3 * tension)
        d.append(
            f"C{fmt(c1[0])} {fmt(c1[1])} {fmt(c2[0])} {fmt(c2[1])} {fmt(x1)} {fmt(y1)}"
        )
    d.append("Z")
    return "".join(d)


def main():
    g = load_field(SRC)
    g = apply_cuts(g, CUTS, LINE_CUTS)
    segs = marching_squares(g, LEVEL)
    loops = chain(segs)
    loops = [lp for lp in loops if len(lp) >= 30]
    loops.sort(key=len, reverse=True)

    # bounding box over all kept loops
    xs = [p[0] for lp in loops for p in lp]
    ys = [p[1] for lp in loops for p in lp]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    print("bbox", x0, y0, x1, y1, "loops", [len(l) for l in loops])

    dens = int(sys.argv[2]) if len(sys.argv) > 2 else 260
    pad = 2.0
    out_loops = []
    total_pts = 0
    for idx, lp in enumerate(loops):
        n = dens if idx == 0 else max(40, dens // 5)
        sm = laplacian(lp, 0.42, 42)
        sm = resample(sm, n)
        sm = [(p[0] - x0 + pad, p[1] - y0 + pad) for p in sm]
        total_pts += len(sm)
        out_loops.append(sm)

    w = x1 - x0 + pad * 2
    h = y1 - y0 + pad * 2
    path = "".join(smooth_path(lp) for lp in out_loops)
    data = {
        "w": round(w, 2),
        "h": round(h, 2),
        "d": path,
        "points": total_pts,
        "loops": len(out_loops),
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f)
    print(f"viewBox 0 0 {w:.2f} {h:.2f}  points={total_pts} loops={len(out_loops)} chars={len(path)}")


if __name__ == "__main__":
    main()
