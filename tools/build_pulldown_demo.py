"""把 High-Lat-Pulldown 的逐帧插画合成为视频，和小程序的划船示范同一套呈现。

源文件是 3 视角 × 6 帧 JPEG，用一个 4 秒循环驱动：
  position 0 → 0.5 下拉，0.5–0.58 顶峰，0.58–1 回放
按 24fps 采样，生成 96 帧序列，再用 ffmpeg 编码成 mp4。
"""
import base64
import os
import re
import subprocess
import tempfile

HTML = r"F:\ggdownload\High-Lat-Pulldown (1).html"
OUT = r"F:\myproject\FitCoach-agent\service\media"
FF = r"C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"

os.makedirs(OUT, exist_ok=True)
html = open(HTML, encoding="utf-8").read()

# 抓出 frames = [[..6..],[..6..],[..6..]] 的顺序
blobs = re.findall(r"data:image/jpeg;base64,([A-Za-z0-9+/=]+)", html)
print("images:", len(blobs))
if len(blobs) != 18:
    raise SystemExit("期望 18 张图，实际 %d 张" % len(blobs))

views = [blobs[0:6], blobs[6:12], blobs[12:18]]
labels = ["pulldown_back", "pulldown_side", "pulldown_front"]

tmp = tempfile.mkdtemp(prefix="pd-")
frames_dir = {name: os.path.join(tmp, name) for name in labels}
for d in frames_dir.values():
    os.makedirs(d, exist_ok=True)

for vi, view in enumerate(views):
    name = labels[vi]
    for fi, b64 in enumerate(view):
        with open(os.path.join(frames_dir[name], f"src{fi}.jpg"), "wb") as fh:
            fh.write(base64.b64decode(b64))

def frame_index(p):
    q = p * 10
    step = q if q <= 5 else 10 - q
    return max(0, min(5, round(step)))

total = 96
for vi, name in enumerate(labels):
    seq_dir = frames_dir[name]
    for k in range(total):
        pos = k / total
        idx = frame_index(pos)
        src = os.path.join(seq_dir, f"src{idx}.jpg")
        dst = os.path.join(seq_dir, f"f{k:03d}.jpg")
        with open(src, "rb") as a, open(dst, "wb") as b:
            b.write(a.read())
    out = os.path.join(OUT, name + ".mp4")
    subprocess.run(
        [FF, "-y", "-hide_banner", "-loglevel", "error",
         "-framerate", "24", "-i", os.path.join(seq_dir, "f%03d.jpg"),
         "-c:v", "libx264", "-preset", "slow", "-crf", "26",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
        check=True,
    )
    print(f"{name}.mp4  {os.path.getsize(out)/1024:.1f} KB")