import base64
import os
import re

HTML = r"F:\ggdownload\Cable-Reverse-Fly-2D-Animation.html"
OUT = r"F:\myproject\FitCoach-agent\service\media"
os.makedirs(OUT, exist_ok=True)

html = open(HTML, encoding="utf-8").read()
vids = re.findall(r'data:video/mp4;base64,([A-Za-z0-9+/=]+)', html)
print("videos:", len(vids))

names = ["rf_back", "rf_front", "rf_diag"]
for i, b64 in enumerate(vids):
    data = base64.b64decode(b64)
    name = names[i] if i < len(names) else f"rf_{i}"
    path = os.path.join(OUT, name + ".mp4")
    with open(path, "wb") as fh:
        fh.write(data)
    print(f"{name}.mp4  {len(data)/1024:.1f} KB")