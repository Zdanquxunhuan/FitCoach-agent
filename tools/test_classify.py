"""用现有视频检验动作识别准不准。"""
import json
from pathlib import Path
import re
import urllib.error

import urllib.request
import uuid

API = "http://127.0.0.1:8100/api/v1/analyses"
VIDEOS = Path(__file__).resolve().parents[1] / ".spike" / "videos"
# 仅作为回归真值。上传一律使用 v.mp4。
CASES = {
    "1af2779823a4373cf5e0cc4ade81d663": "pushdown",
    "30d03622f1a376a89c5d9c6907bfc21b": "dip",
    "8839389be7210dd218239184225caef1": "bench_press",
    "092118bcf2c8ce3faf513ef70e191953": "curl",
    "f5830966084f35d7d67e0414ffdddd0f": "curl",
    "f9ccaa658ef45ea6ec6205f43c03c2c1": "row",
    "975284134e0fa2e9a5c52fcb2944ab26": "reverse_fly",
    "ce8ca1989e4f819eb00881801342b7f5": "reverse_fly",
}


# Frozen outputs for these clips only, not independently labelled rep counts.
EXPECTED_REPS = {"092118bc":2, "1af27798":4, "30d03622":4, "8839389b":4,
                 "97528413":4, "ce8ca198":5, "f5830966":4, "f9ccaa65":2}


def post(path, action="auto"):
    boundary = "----" + uuid.uuid4().hex
    data = path.read_bytes()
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


def main():
    failed = 0
    seen = set()
    for path in sorted(VIDEOS.glob("*")):
        key = re.sub(r"\s*\(\d+\)$", "", path.stem)
        if path.suffix.lower() != ".mp4" or key not in CASES or key in seen:
            continue
        seen.add(key)
        try:
            data = post(path)
            det = data["detected"]
            actual = det["action"]
            if actual.startswith("curl") and det.get("ambiguous"):
                actual = "curl"
            reps = data["reps"]
            ok = (actual == CASES[key] and data["rep_count"] == len(reps) == EXPECTED_REPS[key[:8]]
                  and all(r["t_start"] < r["t_top"] < r["t_bottom_next"] for r in reps)
                  and (actual not in {"dip","bench_press"} or all(r["lower_first"] for r in reps))
                  and (actual != "curl" or bool(det.get("ambiguous"))))
            print(path.name, data["engine"], actual, data["rep_count"], "OK" if ok else "FAIL")
            failed += int(not ok)
        except urllib.error.HTTPError as exc:
            print(path.name, exc.code, exc.read().decode())
            failed += 1
    missing = CASES.keys() - seen
    if missing:
        print("缺少样本", sorted(missing))
    return int(bool(failed or missing))


if __name__ == "__main__":
    raise SystemExit(main())
