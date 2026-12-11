"""分析反向飞鸟示范里「肩膀」那一带到底有什么。

用户说肩膀处看起来怪。先量化：橙色高亮在哪、多大、是否贴在肩膀位置。
"""
import os

import numpy as np
from PIL import Image

MEDIA = r"F:\myproject\FitCoach-agent\service\media"
TMP = r"F:\myproject\FitCoach-agent\.spike\rf_frames"
os.makedirs(TMP, exist_ok=True)

FF = r"C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
import subprocess

for name in ["rf_back", "rf_front", "rf_diag"]:
    src = os.path.join(MEDIA, name + ".mp4")
    out = os.path.join(TMP, name + "_%02d.png")
    subprocess.run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", src, "-vf", "fps=2", out], check=True)
    frames = sorted(f for f in os.listdir(TMP) if f.startswith(name + "_"))
    print(f"\n=== {name} : {len(frames)} frames ===")
    for fn in frames[:4]:
        im = np.asarray(Image.open(os.path.join(TMP, fn)).convert("RGB")).astype(int)
        r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
        # 橙色高亮：红高、绿中、蓝低
        mask = (r > 190) & (g > 100) & (g < 200) & (b < 130) & (r - b > 70)
        n = int(mask.sum())
        if n > 50:
            ys, xs = np.nonzero(mask)
            print(f"  {fn}: 橙色 {n} px  bbox x[{xs.min()},{xs.max()}] y[{ys.min()},{ys.max()}]  中心 ({xs.mean():.0f},{ys.mean():.0f})")
        else:
            print(f"  {fn}: 无橙色区域 ({n} px)")
        print(f"     画面 {im.shape[1]}x{im.shape[0]}")