"""FitCoach analysis service (M2 skeleton).

POST /api/v1/analyses   multipart video + action -> JSON report
GET  /healthz

The uploaded file is deleted as soon as analysis finishes.
"""
from __future__ import annotations

import os
import shutil
import tempfile
import time
import uuid
from typing import Any

import cv2
import mediapipe as mp
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

MODEL = os.environ.get(
    "FITCOACH_MODEL",
    r"F:\myproject\FitCoach-agent\.spike\models\pose_landmarker_lite.task",
)
ENGINE = "0.1.0"
REFERENCE_ROM = 140.0

L_SHOULDER, L_ELBOW, L_WRIST = 11, 13, 15
R_SHOULDER, R_ELBOW, R_WRIST = 12, 14, 16

app = FastAPI(title="FitCoach analysis", version=ENGINE)


def angle_at(a, b, c):
    v1 = np.array(a, float) - np.array(b, float)
    v2 = np.array(c, float) - np.array(b, float)
    n1, n2 = np.linalg.norm(v1), np.linalg.norm(v2)
    if n1 < 1e-6 or n2 < 1e-6:
        return None
    cos = float(np.clip(np.dot(v1, v2) / (n1 * n2), -1, 1))
    return float(np.degrees(np.arccos(cos)))


def smooth(xs: np.ndarray, k: int = 5) -> np.ndarray:
    if k <= 1:
        return xs
    return np.convolve(xs, np.ones(k) / k, mode="same")


def turning_points(xs: np.ndarray, min_swing: float = 25.0):
    pts, direction, last = [], 0, float(xs[0])
    for i in range(1, len(xs) - 1):
        if xs[i] >= xs[i - 1] and xs[i] > xs[i + 1] and direction <= 0:
            if abs(float(xs[i]) - last) < min_swing:
                continue
            pts.append((i, "max"))
            direction, last = 1, float(xs[i])
        elif xs[i] <= xs[i - 1] and xs[i] < xs[i + 1] and direction >= 0:
            if abs(float(xs[i]) - last) < min_swing:
                continue
            pts.append((i, "min"))
            direction, last = -1, float(xs[i])
    return pts


def parabola_peak(xs: np.ndarray, i: int) -> float:
    if i <= 0 or i >= len(xs) - 1:
        return float(xs[i])
    a, b, c = float(xs[i - 1]), float(xs[i]), float(xs[i + 1])
    den = a - 2 * b + c
    if abs(den) < 1e-9:
        return b
    return b - 0.25 * (a - c) * ((a - c) / den)


def analyze(path: str, action: str) -> dict[str, Any]:
    t_start = time.perf_counter()
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise HTTPException(status_code=400, detail="无法解码这个视频文件")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    rows: list[dict[str, Any]] = []
    options = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=MODEL),
        running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=0.4,
        min_pose_presence_confidence=0.4,
        min_tracking_confidence=0.4,
    )
    landmarker = vision.PoseLandmarker.create_from_options(options)

    pose_ms = 0.0
    index = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        t0 = time.perf_counter()
        res = landmarker.detect_for_video(
            mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(index * 1000 / fps))
        )
        pose_ms += (time.perf_counter() - t0) * 1000
        index += 1

        if not res.pose_landmarks:
            continue
        lms = res.pose_landmarks[0]
        pts = [(p.x * width, p.y * height) for p in lms]
        vis = [p.visibility for p in lms]
        rows.append(
            {
                "t": round((index - 1) / fps, 3),
                "flex_l": 180 - (angle_at(pts[L_SHOULDER], pts[L_ELBOW], pts[L_WRIST]) or 180),
                "flex_r": 180 - (angle_at(pts[R_SHOULDER], pts[R_ELBOW], pts[R_WRIST]) or 180),
                "vis_l": min(vis[L_SHOULDER], vis[L_ELBOW], vis[L_WRIST]),
                "vis_r": min(vis[R_SHOULDER], vis[R_ELBOW], vis[R_WRIST]),
            }
        )
    cap.release()
    landmarker.close()

    if len(rows) < 10:
        raise HTTPException(status_code=422, detail="没有检测到足够的人体姿态，请换一段更清晰的视频")

    vis_l = float(np.mean([r["vis_l"] for r in rows]))
    vis_r = float(np.mean([r["vis_r"] for r in rows]))
    side = "left" if vis_l >= vis_r else "right"
    side_vis = max(vis_l, vis_r)
    hidden_vis = min(vis_l, vis_r)

    times = np.array([r["t"] for r in rows])
    flex = np.array([r["flex_" + ("l" if side == "left" else "r")] for r in rows])
    flex_s = smooth(flex, 5)
    pts = turning_points(flex_s)

    reps = []
    for (i0, k0), (i1, k1) in zip(pts, pts[1:]):
        if k0 == "min" and k1 == "max":
            reps.append(
                {
                    "bottom": round(parabola_peak(-flex_s, i0) * -1, 1),
                    "top": round(parabola_peak(flex_s, i1), 1),
                    "up_s": round(float(times[i1] - times[i0]), 2),
                }
            )
        elif k0 == "max" and k1 == "min" and reps:
            reps[-1]["down_s"] = round(float(times[i1] - times[i0]), 2)

    # A "rep" whose top is not above its bottom means the angle series is
    # inverted or the pose was unreliable; never report it as a repetition.
    reps = [r for r in reps if r["top"] > r["bottom"] + 10]

    caveats = []
    if side_vis < 0.6:
        caveats.append("工作侧可见度偏低，角度噪声较大")
    if hidden_vis < 0.6:
        caveats.append("远侧肢体被遮挡，左右差不评")
    if len(reps) < 2:
        caveats.append("完整重复少于 2 次，不做稳定性结论")

    bottom = min((r["bottom"] for r in reps), default=None)
    top = max((r["top"] for r in reps), default=None)
    coverage = round((top - bottom) / REFERENCE_ROM, 3) if reps and bottom is not None else None
    ups = [r["up_s"] for r in reps]
    downs = [r["down_s"] for r in reps if r.get("down_s")]
    tempo = round(float(np.mean(downs) / np.mean(ups)), 2) if downs and ups else None

    headline = _headline(bottom, top, coverage, len(reps))

    return {
        "analysis_id": uuid.uuid4().hex,
        "action": action,
        "engine": {"version": ENGINE, "model": os.path.basename(MODEL)},
        "video": {
            "duration_s": round(len(rows) / fps, 2),
            "fps": round(fps, 2),
            "size": [width, height],
        },
        "quality": {
            "side": side,
            "visibility": round(side_vis, 2),
            "hidden_visibility": round(hidden_vis, 2),
            "caveats": caveats,
        },
        "rep_count": len(reps),
        "reps": reps,
        "metrics": {
            "bottom_flex": bottom,
            "top_flex": top,
            "coverage": coverage,
            "tempo": tempo,
            "reference": {"bottom_max": 15, "top_min": 130, "rom": REFERENCE_ROM},
        },
        "headline": headline,
        "timing_ms": {
            "pose": round(pose_ms),
            "total": round((time.perf_counter() - t_start) * 1000),
        },
    }


def _headline(bottom, top, coverage, reps) -> str:
    if not reps:
        return "这段没有切出完整的重复，建议拍 2 次以上完整动作再试。"
    parts = [f"切出 {reps} 次完整重复"]
    if bottom is not None:
        parts.append(f"底部 {bottom:.0f}°（参考 15° 以内）")
    if top is not None:
        parts.append(f"顶端 {top:.0f}°（参考 130° 以上）")
    if coverage is not None:
        parts.append(f"行程覆盖约 {round(coverage * 100)}%")
    return "，".join(parts) + "。参考值尚未经专业审核，结论为建议性质。"


@app.get("/healthz")
def healthz():
    return {"ok": True, "engine": ENGINE, "model": os.path.basename(MODEL), "exists": os.path.exists(MODEL)}


@app.post("/api/v1/analyses")
async def create_analysis(file: UploadFile = File(...), action: str = Form("curl")):
    suffix = os.path.splitext(file.filename or "video.mp4")[1] or ".mp4"
    tmp_dir = tempfile.mkdtemp(prefix="fitcoach-")
    tmp_path = os.path.join(tmp_dir, "input" + suffix)
    try:
        with open(tmp_path, "wb") as fh:
            shutil.copyfileobj(file.file, fh)
        size = os.path.getsize(tmp_path)
        report = analyze(tmp_path, action)
        report["video"]["bytes"] = size
        return report
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)