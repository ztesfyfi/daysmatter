#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成「刻度」的启动图标（无第三方依赖，只用 zlib 手写 PNG）。

产出：
  res/mipmap-*/ic_launcher.png     传统图标（API 24—25 使用）
  res/mipmap-*/ic_launcher_fg.png  自适应图标前景（API 26+ 使用）
  res/mipmap-anydpi-v26/ic_launcher.xml

图形：蓝底渐变的圆角方块 + 四根高低错落的白色刻度条。
"""

import os
import struct
import zlib

SS = 4  # 超采样倍数

# 品牌色
TOP = (0x2E, 0x7C, 0xF6)
BOTTOM = (0x1B, 0x63, 0xD6)
WHITE = (255, 255, 255)


def chunk(tag, data):
    return (struct.pack(">I", len(data)) + tag + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))


def write_png(path, w, h, rows):
    raw = bytearray()
    for r in rows:
        raw.append(0)          # filter type 0
        raw.extend(r)
    out = b"\x89PNG\r\n\x1a\n"
    out += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    out += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    out += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(out)


def rounded(x, y, x0, y0, x1, y1, r):
    """点 (x, y) 是否落在圆角矩形内，r 为圆角半径。"""
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    dx, dy = x - cx, y - cy
    return dx * dx + dy * dy <= r * r


def bars():
    """四根刻度条：返回 [(x0, y0, x1, y1)]，单位坐标，底边对齐。"""
    width, gap = 0.072, 0.052
    total = 4 * width + 3 * gap
    x = 0.5 - total / 2.0
    base = 0.755
    heights = (0.300, 0.462, 0.376, 0.520)
    out = []
    for h in heights:
        out.append((x, base - h, x + width, base))
        x += width + gap
    return out


def render(size, mode):
    """返回 RGBA 行列表。mode: 'legacy' | 'foreground'"""
    n = size * SS
    rows = []
    scale = 1.0 if mode == "legacy" else 0.78
    rects = []
    for (x0, y0, x1, y1) in bars():
        # 以画布中心缩放
        cx = cy = 0.5
        rects.append((
            cx + (x0 - cx) * scale, cy + (y0 - cy) * scale,
            cx + (x1 - cx) * scale, cy + (y1 - cy) * scale,
        ))
    bar_r = (rects[0][2] - rects[0][0]) / 2.0

    for py in range(size):
        row = bytearray()
        for px in range(size):
            ar = ag = ab = aa = 0.0
            for sy in range(SS):
                v = (py * SS + sy + 0.5) / n
                for sx in range(SS):
                    u = (px * SS + sx + 0.5) / n
                    cr = cg = cb = ca = 0.0
                    if mode == "legacy" and rounded(u, v, 0.0, 0.0, 1.0, 1.0, 0.222):
                        t = v
                        cr = TOP[0] + (BOTTOM[0] - TOP[0]) * t
                        cg = TOP[1] + (BOTTOM[1] - TOP[1]) * t
                        cb = TOP[2] + (BOTTOM[2] - TOP[2]) * t
                        ca = 1.0
                    for (x0, y0, x1, y1) in rects:
                        if rounded(u, v, x0, y0, x1, y1, bar_r):
                            cr, cg, cb, ca = WHITE[0], WHITE[1], WHITE[2], 1.0
                            break
                    if ca > 0:
                        ar += cr * ca
                        ag += cg * ca
                        ab += cb * ca
                        aa += ca
            if aa <= 0:
                row.extend((0, 0, 0, 0))
            else:
                row.extend((
                    int(round(ar / aa)),
                    int(round(ag / aa)),
                    int(round(ab / aa)),
                    int(round(aa / (SS * SS) * 255)),
                ))
        rows.append(row)
    return rows


ADAPTIVE_XML = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/icon_bg" />
    <foreground android:drawable="@mipmap/ic_launcher_fg" />
</adaptive-icon>
"""

DENSITIES = {
    "mdpi": 1.0,
    "hdpi": 1.5,
    "xhdpi": 2.0,
    "xxhdpi": 3.0,
    "xxxhdpi": 4.0,
}

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    res = os.path.abspath(os.path.join(here, "..", "res"))
    for name, factor in DENSITIES.items():
        legacy = int(round(48 * factor))
        fg = int(round(108 * factor))
        write_png(os.path.join(res, "mipmap-" + name, "ic_launcher.png"),
                  legacy, legacy, render(legacy, "legacy"))
        write_png(os.path.join(res, "mipmap-" + name, "ic_launcher_fg.png"),
                  fg, fg, render(fg, "foreground"))
        print("mipmap-%s: %d / %d" % (name, legacy, fg))
    p = os.path.join(res, "mipmap-anydpi-v26", "ic_launcher.xml")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(ADAPTIVE_XML)
    print("adaptive icon xml written")
