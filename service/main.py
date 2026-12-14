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
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from fastapi.responses import FileResponse

from .pose import Pose
from .cycles import segment
from . import classify as classify_module
from . import compare as compare_module
from . import report as report_builder

MODEL = os.environ.get(
    "FITCOACH_MODEL",
    r"F:\myproject\FitCoach-agent\.spike\models\pose_landmarker_lite.task",
)
ENGINE = "0.3.0"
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


def analyze(path: str, action: str, model: str = MODEL) -> dict[str, Any]:
    t_start = time.perf_counter()
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        cap.release()
        raise HTTPException(status_code=400, detail="无法解码这个视频文件")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    rows: list[dict[str, Any]] = []
    landmarker = None
    try:
        landmarker = Pose(model)

        pose_ms = 0.0
        index = 0
        last_ms = -1
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            t0 = time.perf_counter()
            pts_ms = cap.get(cv2.CAP_PROP_POS_MSEC)
            ms = round(pts_ms) if np.isfinite(pts_ms) and pts_ms > last_ms else round(index*1000/fps)
            last_ms = max(last_ms+1, ms)
            result = landmarker.frame(frame, index, last_ms)
            pose_ms += (time.perf_counter() - t0) * 1000
            index += 1
            if result is None:
                continue
            pts, vis = result

            shoulder_mid = ((pts[L_SHOULDER][0] + pts[R_SHOULDER][0]) / 2,
                            (pts[L_SHOULDER][1] + pts[R_SHOULDER][1]) / 2)
            hip_mid = ((pts[L_HIP][0] + pts[R_HIP][0]) / 2, (pts[L_HIP][1] + pts[R_HIP][1]) / 2)

            torso = float(np.degrees(np.arctan2(abs(shoulder_mid[0] - hip_mid[0]),
                                                max(1e-6, abs(shoulder_mid[1] - hip_mid[1])))))
            neck = angle_at(hip_mid, pts[NOSE], shoulder_mid)
            head_angle = 0.0 if neck is None else 180 - neck

            rows.append(
                {
                    "idx": len(rows),
                    "signed": float(np.degrees(np.arctan2(shoulder_mid[0]-hip_mid[0], max(1, hip_mid[1]-shoulder_mid[1])))),
                    "hips": min(vis[L_HIP], vis[R_HIP]),
                    "t": last_ms / 1000,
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
    finally:
        cap.release()
        if landmarker is not None:
            landmarker.close()
    if len(rows) < 10:
        raise HTTPException(status_code=422, detail="没有检测到足够的人体姿态，请换一段更清晰的视频")

    vis_l = float(np.mean([r["vis_l"] for r in rows]))
    vis_r = float(np.mean([r["vis_r"] for r in rows]))
    side = "left" if vis_l >= vis_r else "right"
    side_key = "l" if side == "left" else "r"
    side_vis = max(vis_l, vis_r)
    hidden_vis = min(vis_l, vis_r)

    observed = sum(r["vis_"+side_key] >= 0.55 for r in rows) / index
    if observed < 0.55:
        raise HTTPException(422, "肩、肘或手腕长时间被遮挡，请换到无遮挡的一侧重拍")

    # ---- 动作识别（action 传 "auto" 时）----
    visible = [r for r in rows if r["vis_"+side_key] >= 0.55]
    _torso_all = [r["torso"] for r in visible]
    _wx = [r["wx" + side_key] for r in visible]
    _wy = [r["wy" + side_key] for r in visible]
    # Classification thresholds were fitted on frame-normalized travel.
    _hand_dx = max(_wx) - min(_wx)
    _hand_dy = max(_wy) - min(_wy)
    _feats = classify_module.features(
        visible, side_key, _hand_dx, _hand_dy, max(_torso_all) - min(_torso_all), height
    )
    detected = classify_module.classify(_feats)
    if action == "auto":
        action = detected["action"]
    else:
        detected["ambiguous"] = None

    reps, partial = segment(rows, side_key, action == "reverse_fly")
    if not reps:
        raise HTTPException(422, "未找到完整往返，请拍清肩、肘和手腕，保留起始与回放过程")
    caveats = []
    if partial:
        caveats.append(f"有 {partial} 段未观察到完整回放，未计入次数")
    if side_vis < 0.6:
        caveats.append("工作侧可见度偏低，角度噪声较大")
    if hidden_vis < 0.6:
        caveats.append("远侧肢体被遮挡，左右差不评")
    if len(reps) < 2:
        caveats.append("完整重复少于 2 次，不做稳定性结论")

    bottom = float(np.median([r["bottom"] for r in reps]))
    top = float(np.median([r["top"] for r in reps]))
    coverage = round((top - bottom) / REFERENCE_ROM, 3) if reps and bottom is not None else None
    ups = [r["up_s"] for r in reps]
    downs = [r["down_s"] for r in reps if r.get("down_s")]
    tempo = round(float(np.mean(downs) / np.mean(ups)), 2) if downs and ups else None

    torsos = [r["torso"] for r in reps if r["torso"] is not None]
    torso_range = float(np.median(torsos)) if torsos else 0.0
    head_angle = float(np.mean([r["head"] for r in rows]))
    head_range = float(np.ptp([r["head"] for r in rows]))
    shoulder_swing = float(np.median([r["swing"] for r in reps]))
    duration = round(last_ms/1000 + 1/fps, 2)

    # Use the cycle nearest the median and sample release after the peak.
    keyframes = {}
    if reps:
        r0 = min(reps, key=lambda r: abs(r["top"]-top)+abs(r["bottom"]-bottom))
        i_mid = (r0["i1"] + r0["i2"]) // 2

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
    vertical_ratio = _feats["hand_vertical_ratio"]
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
    if detected["action"].split("_")[0] != action.split("_")[0] and detected["confidence"] >= 65:
        warning = {"suspected": detected["action"], "message": "画面与所选动作可能不符，请核对动作后再比较。"}
    if warning:
        coach["limitations"].insert(0, warning["message"])
        coach["warning"] = warning

    return {
        "analysis_id": uuid.uuid4().hex,
        "action": action,
        "engine": {"version": ENGINE, "model": os.path.basename(model)},
        "video": {"duration_s": duration, "fps": round(fps, 2), "size": [width, height]},
        "quality": {
            "side": side,
            "observed": round(observed, 3),
            "partial": partial,
            "visibility": round(side_vis, 2),
            "hidden_visibility": round(hidden_vis, 2),
            "caveats": caveats,
        },
        "rep_count": len(reps),
        "reps": [{k: v for k, v in r.items() if k not in ("i0", "i1", "i2")} for r in reps],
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
        with open(tmp_path, "rb") as source:
            digest = hashlib.file_digest(source, "md5").hexdigest()[:10]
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
