"""FitCoach analysis service.

POST /api/v1/analyses   multipart video + action -> JSON report
GET  /healthz

The uploaded file is deleted as soon as analysis finishes.
"""
from __future__ import annotations

import hashlib
import json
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
from pydantic import BaseModel
from fastapi.responses import FileResponse
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from . import classify as classify_module
from . import compare as compare_module
from . import report as report_builder

MODEL = os.environ.get(
    "FITCOACH_MODEL",
    r"F:\myproject\FitCoach-agent\.spike\models\pose_landmarker_lite.task",
)
ENGINE = "0.2.0"
REFERENCE_ROM = 140.0

L_SHOULDER, L_ELBOW, L_WRIST = 11, 13, 15
R_SHOULDER, R_ELBOW, R_WRIST = 12, 14, 16
L_HIP, R_HIP = 23, 24
NOSE = 0

class CompareRequest(BaseModel):
    before_id: str
    after_id: str


app = FastAPI(title="FitCoach analysis", version=ENGINE)

# 分析结果缓存：小程序分两次上传后，用 id 来对比（1 小时过期）
ANALYSES: dict[str, tuple[float, dict]] = {}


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

        shoulder_mid = ((pts[L_SHOULDER][0] + pts[R_SHOULDER][0]) / 2,
                        (pts[L_SHOULDER][1] + pts[R_SHOULDER][1]) / 2)
        hip_mid = ((pts[L_HIP][0] + pts[R_HIP][0]) / 2, (pts[L_HIP][1] + pts[R_HIP][1]) / 2)

        torso = float(np.degrees(np.arctan2(abs(shoulder_mid[0] - hip_mid[0]),
                                            max(1e-6, abs(shoulder_mid[1] - hip_mid[1])))))
        neck = angle_at(hip_mid, pts[NOSE], shoulder_mid)
        head_angle = 0.0 if neck is None else 180 - neck

        rows.append(
            {
                "t": round((index - 1) / fps, 3),
                "flex_l": 180 - (angle_at(pts[L_SHOULDER], pts[L_ELBOW], pts[L_WRIST]) or 180),
                "flex_r": 180 - (angle_at(pts[R_SHOULDER], pts[R_ELBOW], pts[R_WRIST]) or 180),
                "shf_l": 180 - (angle_at(pts[L_HIP], pts[L_SHOULDER], pts[L_ELBOW]) or 180),
                "shf_r": 180 - (angle_at(pts[R_HIP], pts[R_SHOULDER], pts[R_ELBOW]) or 180),
                "torso": torso,
                "wxl": round(pts[L_WRIST][0] / width, 4),
                "wyl": round(pts[L_WRIST][1] / height, 4),
                "wxr": round(pts[R_WRIST][0] / width, 4),
                "wyr": round(pts[R_WRIST][1] / height, 4),
                "head": head_angle,
                "pts": pts,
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
    side_key = "l" if side == "left" else "r"
    side_vis = max(vis_l, vis_r)
    hidden_vis = min(vis_l, vis_r)

    times = np.array([r["t"] for r in rows])

    # ---- 动作识别（action 传 "auto" 时）----
    _flex_all = [r["flex_" + side_key] for r in rows]
    _shf_all = [r["shf_" + side_key] for r in rows]
    _torso_all = [r["torso"] for r in rows]
    _wx = [r["wx" + side_key] for r in rows]
    _wy = [r["wy" + side_key] for r in rows]
    _hand_dx = max(_wx) - min(_wx)
    _hand_dy = max(_wy) - min(_wy)
    _feats = classify_module.features(
        rows, side_key, _hand_dx, _hand_dy, max(_torso_all) - min(_torso_all), height
    )
    detected = None
    if action == "auto":
        detected = classify_module.classify(_feats)
        action = detected["action"]

    # 反向飞鸟几乎不靠屈肘，切分信号改用肩部开合；其余动作仍用肘角
    if action == "reverse_fly":
        flex = np.array([r["shf_" + side_key] for r in rows])
    else:
        flex = np.array([r["flex_" + side_key] for r in rows])
    flex_s = smooth(flex, 5)
    pts = turning_points(flex_s)

    reps: list[dict[str, Any]] = []
    for (i0, k0), (i1, k1) in zip(pts, pts[1:]):
        if k0 == "min" and k1 == "max":
            reps.append(
                {
                    "bottom": round(parabola_peak(-flex_s, i0) * -1, 1),
                    "top": round(parabola_peak(flex_s, i1), 1),
                    "up_s": round(float(times[i1] - times[i0]), 2),
                    "t_top": round(float(times[i1]), 2),
                    "i0": int(i0),
                    "i1": int(i1),
                }
            )
        elif k0 == "max" and k1 == "min" and reps:
            reps[-1]["down_s"] = round(float(times[i1] - times[i0]), 2)
            reps[-1]["t_bottom_next"] = round(float(times[i1]), 2)

    # A rep whose top is not above its bottom means the angle series is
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

    torso_range = float(max((r["torso"] for r in rows), default=0) - min((r["torso"] for r in rows), default=0))
    head_angle = float(np.mean([r["head"] for r in rows])) if rows else 0.0
    head_range = float(max((r["head"] for r in rows), default=0) - min((r["head"] for r in rows), default=0))
    shoulder_swing = 0.0
    if reps:
        swings = []
        for r in reps:
            seg = [x["shf_" + side_key] for x in rows[r["i0"]: r["i1"] + 1]]
            if seg:
                swings.append(max(seg) - min(seg))
        shoulder_swing = float(np.mean(swings)) if swings else 0.0

    duration = round(len(rows) / fps, 2)

    # 关键帧：取第一次重复的底部、顶部、回放中点，归一化后给前端画骨架对比
    keyframes = {}
    if reps:
        r0 = reps[0]
        i_mid = r0["i0"] + max(1, (r0["i1"] - r0["i0"]) // 2)

        def _norm(idx: int):
            if idx < 0 or idx >= len(rows):
                return None
            pts = rows[idx]["pts"]
            sh = ((pts[L_SHOULDER][0] + pts[R_SHOULDER][0]) / 2,
                  (pts[L_SHOULDER][1] + pts[R_SHOULDER][1]) / 2)
            hp = ((pts[L_HIP][0] + pts[R_HIP][0]) / 2,
                  (pts[L_HIP][1] + pts[R_HIP][1]) / 2)
            torso = ((sh[0] - hp[0]) ** 2 + (sh[1] - hp[1]) ** 2) ** 0.5 or 1.0
            return [[round((p[0] - hp[0]) / torso, 3), round((p[1] - hp[1]) / torso, 3)] for p in pts]

        keyframes = {
            "start": _norm(r0["i0"]),
            "peak": _norm(min(r0["i1"], len(rows) - 1)),
            "release": _norm(min(i_mid, len(rows) - 1)),
        }
    # 手部行程方向：弯举手往上走（纵向），划船手往身体走（横向）。
    def _travel(key: str) -> tuple[float, float]:
        xs = [r["wx" + side_key] for r in rows]
        ys = [r["wy" + side_key] for r in rows]
        return (max(xs) - min(xs), max(ys) - min(ys))

    hand_dx, hand_dy = _travel("")
    vertical_ratio = float(hand_dy / max(hand_dx, 1e-4))
    metrics = {
        "action": action,
        "duration_s": duration,
        "rep_count": len(reps),
        "avg_rep_s": round(float(np.mean([u + (d or 0) for u, d in zip(ups, [r.get("down_s") for r in reps] or [0])])), 2) if reps else None,
        "bottom_flex": round(bottom, 1) if bottom is not None else None,
        "top_flex": round(top, 1) if top is not None else None,
        "coverage": coverage,
        "tempo": tempo,
        "torso_range": round(torso_range, 1),
        "shoulder_swing": round(shoulder_swing, 1),
        "head_angle": round(head_angle, 1),
        "hand_vertical_ratio": round(vertical_ratio, 2),
        "head_range": round(head_range, 1),
        "caveats": caveats,
        "reps": reps,
    }

    coach = report_builder.build(metrics)
    warning = _action_mismatch(action, vertical_ratio, shoulder_swing)
    if warning:
        coach["limitations"].insert(0, warning["message"])
        coach["warning"] = warning

    return {
        "analysis_id": uuid.uuid4().hex,
        "action": action,
        "engine": {"version": ENGINE, "model": os.path.basename(MODEL)},
        "video": {"duration_s": duration, "fps": round(fps, 2), "size": [width, height]},
        "quality": {
            "side": side,
            "visibility": round(side_vis, 2),
            "hidden_visibility": round(hidden_vis, 2),
            "caveats": caveats,
        },
        "rep_count": len(reps),
        "reps": [{k: v for k, v in r.items() if k not in ("i0", "i1")} for r in reps],
        "metrics": {
            "bottom_flex": metrics["bottom_flex"],
            "top_flex": metrics["top_flex"],
            "coverage": coverage,
            "tempo": tempo,
            "torso_range": metrics["torso_range"],
            "shoulder_swing": metrics["shoulder_swing"],
            "head_angle": metrics["head_angle"],
            "hand_vertical_ratio": round(vertical_ratio, 2),
            "reference": {"bottom_max": 15, "top_min": 130, "rom": REFERENCE_ROM},
        },
        "report": coach,
        "detected": detected,
        "keyframes": keyframes,
        "timing_ms": {"pose": round(pose_ms), "total": round((time.perf_counter() - t_start) * 1000)},
    }


def _action_mismatch(action: str, vertical_ratio: float, shoulder_swing: float) -> dict[str, str] | None:
    """Do the numbers look like a different exercise than the one chosen?

    A curl lifts the hand vertically; a row pulls it horizontally toward the
    body. A side view separates them well enough for a heads-up — never an
    automatic switch, because the user knows what they did.
    """
    # 弯举和高位下拉都是「手上下走」，划船才是横向
    if action == "reverse_fly":
        # 反向飞鸟的手臂主要向两侧打开，侧视角的「手部上下比」没有判据
        return None
    wants_vertical = action.startswith("curl") or action == "pulldown"
    if wants_vertical and vertical_ratio < 1.0 and shoulder_swing > 18:
        return {
            "suspected": "row",
            "message": "这条视频的手部轨迹更像横向拉动（划船），不像弯举。如果选错了动作，请重新选择后再分析一次。",
        }
    if not wants_vertical and vertical_ratio > 1.8:
        return {
            "suspected": "curl",
            "message": "这条视频的手部轨迹更像纵向抬起（弯举），不像划船。如果选错了动作，请重新选择后再分析一次。",
        }
    return None


@app.post("/api/v1/compare_ids")
async def compare_by_ids(req: CompareRequest):
    """动作进化：用两次分析的 id 直接对比。

    wx.uploadFile 一次只能传一个文件，所以小程序先分别分析两段视频拿到 id，
    再调这个接口做对比。
    """
    now = time.time()
    for key in [k for k, v in ANALYSES.items() if now - v[0] > 3600]:
        ANALYSES.pop(key, None)

    before = ANALYSES.get(req.before_id)
    after = ANALYSES.get(req.after_id)
    if not before or not after:
        raise HTTPException(status_code=404, detail="分析记录已过期，请重新上传")

    result = compare_module.compare(before[1], after[1])
    return result


@app.post("/api/v1/compare")
async def compare_two(
    before: UploadFile = File(...),
    after: UploadFile = File(...),
    action: str = Form("row"),
):
    """动作进化：同一动作的两段视频，逐维度对比。"""
    tmp_dir = tempfile.mkdtemp(prefix="fitcoach-cmp-")
    try:
        reports = []
        for tag, upload in (("before", before), ("after", after)):
            suffix = os.path.splitext(upload.filename or "v.mp4")[1] or ".mp4"
            path = os.path.join(tmp_dir, tag + suffix)
            with open(path, "wb") as fh:
                shutil.copyfileobj(upload.file, fh)
            reports.append(analyze(path, action))
        result = compare_module.compare(reports[0], reports[1])
        counts = result["counts"]
        print(
            "[compare] %s improved=%d kept=%d regressed=%d"
            % (action, counts["improved"], counts["kept"], counts["regressed"]),
            flush=True,
        )
        return result
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@app.get("/api/v1/media/{name}")
def get_media(name: str):
    """动作示范视频（内置素材，按角度分文件）"""
    safe = os.path.basename(name)
    path = os.path.join(os.path.dirname(__file__), "media", safe)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="没有这个素材")
    return FileResponse(path, media_type="video/mp4")


@app.get("/api/v1/demos/{action}")
def get_demo(action: str):
    path = os.path.join(os.path.dirname(__file__), "demos", f"{action}.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="这个动作还没有示范动画")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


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
        digest = hashlib.md5(open(tmp_path, "rb").read()).hexdigest()[:10]
        result = analyze(tmp_path, action)
        print(
            f"[analysis] id={result['analysis_id']} md5={digest} bytes={size} "
            f"file={file.filename!r} reps={result['rep_count']}",
            flush=True,
        )
        result["video"]["bytes"] = size
        ANALYSES[result["analysis_id"]] = (time.time(), result)
        if len(ANALYSES) > 40:
            ANALYSES.pop(next(iter(ANALYSES)))
        result["video"]["md5"] = digest
        return result
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
