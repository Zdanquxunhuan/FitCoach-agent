"""用现有视频检验动作识别准不准。"""
import json
import os

import urllib.request
import uuid

API = "http://127.0.0.1:8100/api/v1/analyses"
VIDEOS = r"F:\myproject\FitCoach-agent\.spike\videos"

cases = [
    ("092118bcf2c8ce3faf513ef70e191953.mp4", "站姿杠铃弯举"),
    ("f5830966084f35d7d67e0414ffdddd0f.mp4", "绳索弯举"),
    ("f9ccaa658ef45ea6ec6205f43c03c2c1.mp4", "坐姿划船"),
]


def post(path, action="auto"):
    boundary = "----" + uuid.uuid4().hex
    data = open(path, "rb").read()
    body = b""
    body += f"--{boundary}\r\n".encode()
    body += b'Content-Disposition: form-data; name="action"\r\n\r\n' + action.encode() + b"\r\n"
    body += f"--{boundary}\r\n".encode()
    body += b'Content-Disposition: form-data; name="file"; filename="v.mp4"\r\n'
    body += b"Content-Type: video/mp4\r\n\r\n" + data + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(API, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read())


for fn, truth in cases:
    d = post(os.path.join(VIDEOS, fn))
    det = d.get("detected") or {}
    ok = det.get("name") == truth or (truth in ("站姿杠铃弯举", "绳索弯举") and det.get("action", "").startswith("curl"))
    print(f"{truth:12s} → 识别为 {det.get('name')}  ({det.get('confidence')}%)  "
          f"{'✓' if ok else '✗'}   分数 {det.get('scores')}")
    if det.get("ambiguous"):
        print("     备注:", det["ambiguous"])