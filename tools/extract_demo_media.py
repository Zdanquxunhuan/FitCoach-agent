import base64
import os
import re

SRC = r"F:\ggdownload\Seated-Row (2).html"
OUT = r"F:\myproject\FitCoach-agent\service\media"
os.makedirs(OUT, exist_ok=True)

html = open(SRC, encoding="utf-8").read()
vids = re.findall(r'data:video/mp4;base64,([A-Za-z0-9+/=]+)', html)
print("found", len(vids), "videos")

names = ["row_back", "row_side", "row_front"]
for i, b64 in enumerate(vids):
    data = base64.b64decode(b64)
    name = names[i] if i < len(names) else f"row_{i}"
    path = os.path.join(OUT, name + ".mp4")
    with open(path, "wb") as fh:
        fh.write(data)
    print(f"{name}.mp4  {len(data)/1024:.1f} KB")

# 海报图也一起抽出来，作为 video 的封面
posters = re.findall(r'data:image/jpeg;base64,([A-Za-z0-9+/=]+)', html)
print("found", len(posters), "posters")
if posters:
    with open(os.path.join(OUT, "row_poster.jpg"), "wb") as fh:
        fh.write(base64.b64decode(posters[0]))
    print("row_poster.jpg saved")