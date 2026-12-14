import json
import os

SRC = r"F:\myproject\FitCoach-agent\.spike\cmp3.json"
OUT = r"F:\myproject\FitCoach-agent\.artideck\artifacts\artboard\fitcoach-sage\pages\kfdata.js"

d = json.load(open(SRC, encoding="utf-8"))
before = d["keyframes"]["before"]["peak"]
after = d["keyframes"]["after"]["peak"]
with open(OUT, "w", encoding="utf-8") as fh:
    fh.write("window.KF = " + json.dumps({"before": before, "after": after}) + ";\n")
print("written", os.path.getsize(OUT), "bytes")