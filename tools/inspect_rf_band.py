"""橙色高亮是贴在肩膀上，还是浮在外面的一条横带？"""
import os

import numpy as np
from PIL import Image

TMP = r"F:\myproject\FitCoach-agent\.spike\rf_frames"

for name, fn in [("rf_back", "rf_back_03.png"), ("rf_front", "rf_front_04.png"), ("rf_diag", "rf_diag_04.png")]:
    im = np.asarray(Image.open(os.path.join(TMP, fn)).convert("RGB")).astype(int)
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    mask = (r > 190) & (g > 100) & (g < 200) & (b < 130) & (r - b > 70)
    ys, xs = np.nonzero(mask)
    if len(ys) == 0:
        print(name, "no orange")
        continue
    cx = int(xs.mean())
    top, bot = ys.min(), ys.max()
    print(f"\n=== {name} ({fn}) ===")
    print(f"  橙色带 y[{top},{bot}]  x[{xs.min()},{xs.max()}]  中心 x={cx}")
    for dy in (-14, -8, -3, 0, 3, 8, 14):
        y = int(np.clip(top + (bot - top) // 2 + dy, 0, im.shape[0] - 1))
        px = im[y, cx]
        tag = "橙" if mask[y, cx] else ("背景/暗" if px.max() < 90 else "身体")
        print(f"    y={y:3d}  中心色 {tuple(px)}  {tag}")
    # 这一行有多少像素是橙色 / 有多少是明显背景
    row = mask[int((top + bot) / 2)]
    print(f"    该行橙色像素 {int(row.sum())} / 宽 {im.shape[1]}")