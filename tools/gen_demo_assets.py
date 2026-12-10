import base64
import os

SRC = r"F:\myproject\FitCoach-agent\service\media"
OUT = r"F:\myproject\FitCoach-agent\miniapp\assets"
os.makedirs(OUT, exist_ok=True)

names = ["row_back", "row_side", "row_front"]
for name in names:
    path = os.path.join(SRC, name + ".mp4")
    data = open(path, "rb").read()
    b64 = base64.b64encode(data).decode()
    out = os.path.join(OUT, f"demo_{name}.js")
    with open(out, "w", encoding="utf-8") as fh:
        fh.write('module.exports = "' + b64 + '";\n')
    print(f"{name}: {len(data)/1024:.1f} KB -> {os.path.basename(out)} {os.path.getsize(out)/1024:.1f} KB")