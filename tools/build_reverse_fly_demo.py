"""把 Cable-Reverse-Fly 的两帧精灵图合成为循环视频。

源文件是一张 1440x720 的 webp，左右各一帧：
  左 = 起始姿势，右 = 展开姿势
用 24fps 生成 2.5 秒循环：起 → 展开 → 起，中间做缓动过渡，
比直接切换两帧顺眼（原页面就是硬切的两帧）。
"""
import base64
import io
import os
import re
import subprocess
import tempfile

from PIL import Image

HTML = r"F:\ggdownload\Cable-Reverse-Fly-2D.html"
OUT = r"F:\myproject\FitCoach-agent\service\media"
FF = r"C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"

os.makedirs(OUT, exist_ok=True)
html = open(HTML, encoding="utf-8").read()
b64 = re.search(r"data:image/webp;base64,([A-Za-z0-9+/=]+)", html).group(1)
sprite = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
print("sprite:", sprite.size)

w, h = sprite.size
half = w // 2
start = sprite.crop((0, 0, half, h))
opened = sprite.crop((half, 0, w, h))
print("frame:", start.size)

# 缩到 480 宽，控制体积
target = 480
scale = target / start.width
size = (target, int(start.height * scale))
start = start.resize(size, Image.LANCZOS)
opened = opened.resize(size, Image.LANCZOS)

FPS = 24
DUR = 2.5
N = int(FPS * DUR)
tmp = tempfile.mkdtemp(prefix="rf-")


def ease(t):
    return t * t * (3 - 2 * t)


for k in range(N):
    t = k / N  # 0..1
    if t < 0.16:
        img = start
    elif t < 0.36:
        a = ease((t - 0.16) / 0.20)
        img = Image.blend(start, opened, a)
    elif t < 0.64:
        img = opened
    elif t < 0.84:
        a = ease((t - 0.64) / 0.20)
        img = Image.blend(opened, start, a)
    else:
        img = start
    img.save(os.path.join(tmp, f"f{k:03d}.png"))

out = os.path.join(OUT, "reverse_fly_pose.mp4")
subprocess.run(
    [FF, "-y", "-hide_banner", "-loglevel", "error",
     "-framerate", str(FPS), "-i", os.path.join(tmp, "f%03d.png"),
     "-c:v", "libx264", "-preset", "slow", "-crf", "26",
     "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
    check=True,
)
print(f"{os.path.basename(out)}  {os.path.getsize(out)/1024:.1f} KB  {size}")