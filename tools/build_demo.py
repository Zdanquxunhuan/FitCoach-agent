"""视频 -> 归一化骨架序列 JSON（动作示范用）。

用法:
    python tools/build_demo.py <video> <action> [--title T] [--license L] [--source URL]

输出 service/demos/<action>.json:
{
  "action": "curl_barbell",
  "fps": 30,
  "frame_count": 120,
  "points": [[[x,y] x33], ...],   # 以髋中点为原点、以躯干长为 1 的归一化坐标，y 向下
  "source": {"title": "...", "license": "...", "url": "..."}
}
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

MODEL = os.environ.get(
    "FITCOACH_MODEL",
    r"F:\myproject\FitCoach-agent\.spike\models\pose_landmarker_lite.task",
)
OUT_DIR = r"F:\myproject\FitCoach-agent\service\demos"

L_SH, R_SH = 11, 12
L_HIP, R_HIP = 23, 24
L_WR, R_WR = 15, 16


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("action")
    ap.add_argument("--title", default="")
    ap.add_argument("--license", default="")
    ap.add_argument("--source", default="")
    ap.add_argument("--max-frames", type=int, default=180)
    args = ap.parse_args()

    cap = cv2.VideoCapture(args.video)
    if not cap.isOpened():
        print("cannot open", args.video)
        return 1
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    opts = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=MODEL),
        running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=0.4,
        min_pose_presence_confidence=0.4,
        min_tracking_confidence=0.4,
    )
    lm = vision.PoseLandmarker.create_from_options(opts)

    raw: list[list[tuple[float, float]] | None] = []
    i = 0
    while len(raw) < args.max_frames:
        ok, frame = cap.read()
        if not ok:
            break
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        res = lm.detect_for_video(
            mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(i * 1000 / fps))
        )
        i += 1
        if not res.pose_landmarks:
            raw.append(None)
            continue
        pts = [(p.x * width, p.y * height) for p in res.pose_landmarks[0]]
        raw.append(pts)
    cap.release()
    lm.close()

    frames = [f for f in raw if f]
    if len(frames) < 10:
        print(f"only {len(frames)} frames with a pose; need at least 10")
        return 1

    # 归一化：髋中点为原点，躯干长度（肩中点到髋中点）为 1，y 向下
    out_points = []
    for pts in frames:
        sh = np.array([(pts[L_SH][0] + pts[R_SH][0]) / 2, (pts[L_SH][1] + pts[R_SH][1]) / 2])
        hp = np.array([(pts[L_HIP][0] + pts[R_HIP][0]) / 2, (pts[L_HIP][1] + pts[R_HIP][1]) / 2])
        torso = float(np.linalg.norm(sh - hp)) or 1.0
        arr = [((p[0] - hp[0]) / torso, (p[1] - hp[1]) / torso) for p in pts]
        out_points.append([[round(x, 3), round(y, 3)] for x, y in arr])

    os.makedirs(OUT_DIR, exist_ok=True)
    payload = {
        "action": args.action,
        "fps": round(fps, 2),
        "frame_count": len(out_points),
        "duration_s": round(len(out_points) / fps, 2),
        "points": out_points,
        "source": {
            "title": args.title,
            "license": args.license,
            "url": args.source,
            "note": "坐标以髋中点为原点、躯干长度为 1 归一化，可直接用于不同身高的人。",
        },
    }
    path = os.path.join(OUT_DIR, f"{args.action}.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(path) / 1024
    print(f"wrote {path}  frames={len(out_points)}  {size_kb:.1f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())