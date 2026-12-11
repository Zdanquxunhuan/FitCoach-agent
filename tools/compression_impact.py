"""压缩到什么程度会开始影响分析结论？

同一段视频 → 四档压缩 → 同一套分析 → 对比关键指标。
"""
import json
import os
import subprocess
import urllib.request

FF = r"C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
SRC = r"F:\myproject\FitCoach-agent\.spike\videos\f9ccaa658ef45ea6ec6205f43c03c2c1.mp4"
OUT = r"F:\myproject\FitCoach-agent\.spike\compress_test"
API = "http://127.0.0.1:8100/api/v1/analyses"

os.makedirs(OUT, exist_ok=True)

# 720x1280 源 → 不同缩放比例与码率，对应小程序的两组参数
VARIANTS = [
    ("原片 720p", 1.0, 2000),
    ("0.5 缩放 600k", 0.5, 600),
    ("0.38 缩放 420k", 0.38, 420),
    ("0.36 缩放 380k", 0.36, 380),
    ("0.25 缩放 250k", 0.25, 250),
]

results = []
for label, scale, bitrate in VARIANTS:
    w = int(720 * scale) // 2 * 2
    out = os.path.join(OUT, f"v_{int(scale*100)}_{bitrate}.mp4")
    subprocess.run(
        [FF, "-y", "-hide_banner", "-loglevel", "error", "-i", SRC,
         "-vf", f"scale={w}:-2", "-c:v", "libx264", "-preset", "veryfast",
         "-b:v", f"{bitrate}k", "-pix_fmt", "yuv420p", "-an",
         "-movflags", "+faststart", out],
        check=True,
    )
    size_kb = os.path.getsize(out) / 1024
    print(f"{label}: {w}px  {size_kb:.0f} KB")
    results.append((label, out, w, size_kb))


def post(path):
    import uuid
    boundary = "----" + uuid.uuid4().hex
    with open(path, "rb") as fh:
        data = fh.read()
    body = b""
    body += f"--{boundary}\r\n".encode()
    body += b'Content-Disposition: form-data; name="action"\r\n\r\nrow\r\n'
    body += f"--{boundary}\r\n".encode()
    body += b'Content-Disposition: form-data; name="file"; filename="v.mp4"\r\n'
    body += b"Content-Type: video/mp4\r\n\r\n" + data + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(API, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read())


print("\n=== 分析结果对比 ===")
rows = []
for label, path, w, size_kb in results:
    d = post(path)
    m = d["metrics"]
    r = d["report"]
    rows.append({
        "label": label,
        "w": w,
        "kb": round(size_kb),
        "reps": d["rep_count"],
        "bottom": m.get("bottom_flex"),
        "top": m.get("top_flex"),
        "torso": m.get("torso_range"),
        "shoulder": m.get("shoulder_swing"),
        "verdict": r["verdict"],
        "issues": [c["label"] + ":" + c["grade"] for c in r["checks"]],
    })
    print(f"{label:16s} {w:4d}px {size_kb:5.0f}KB  reps={d['rep_count']}  "
          f"bottom={m.get('bottom_flex')}  top={m.get('top_flex')}  torso={m.get('torso_range')}")

json.dump(rows, open(os.path.join(OUT, "result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

print("\n=== 判定是否一致 ===")
base = rows[0]["issues"]
for r in rows[1:]:
    same = r["issues"] == base
    print(f"{r['label']:16s} 与基准一致: {'是' if same else '否'}")
    if not same:
        print("   基准:", base)
        print("   该档:", r["issues"])