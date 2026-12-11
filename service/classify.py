"""动作自动识别：用几何特征判断这是哪个动作。

不训练模型——五个动作的差别在「手往哪走、肘角变多少、躯干动不动」，
用几条规则就能分开。分不开的情况如实降级（比如两种弯举）。
"""
from __future__ import annotations

from typing import Any

ACTIONS = ["curl_barbell", "curl_cable", "row", "pulldown", "reverse_fly"]

NAMES = {
    "curl_barbell": "站姿杠铃弯举",
    "curl_cable": "绳索弯举",
    "row": "坐姿划船",
    "pulldown": "双臂独立式器械高位下拉",
    "reverse_fly": "龙门架站姿反向飞鸟",
}


def classify(f: dict[str, Any]) -> dict[str, Any]:
    """f 是整段视频的几何特征，见 features()。

    返回 top1 + 置信度 + 所有候选分数。
    """
    elbow = f["elbow_range"]
    shf = f["shf_range"]
    torso = f["torso_range"]
    ratio = f["hand_vertical_ratio"]
    hand_over_head = f["hand_above_shoulder"]   # 手是否抬到肩以上
    hand_below_hip = f["hand_below_hip"]        # 手是否垂到髋以下

    scores: dict[str, float] = {}

    # 高位下拉：手从头顶拉下来 —— 手在起始时明显高于肩
    scores["pulldown"] = 0.0
    if hand_over_head:
        scores["pulldown"] += 55
    if elbow >= 40:
        scores["pulldown"] += 20
    if ratio > 1.2:
        scores["pulldown"] += 15
    if torso <= 25:
        scores["pulldown"] += 10

    # 反向飞鸟：肘角几乎不变，靠肩部横向打开
    scores["reverse_fly"] = 0.0
    if elbow < 30:
        scores["reverse_fly"] += 55
    if shf >= 25:
        scores["reverse_fly"] += 25
    if torso <= 20:
        scores["reverse_fly"] += 15
    if not hand_over_head:
        scores["reverse_fly"] += 5

    # 划船：手横向走、躯干前后动得多
    scores["row"] = 0.0
    if ratio < 1.0:
        scores["row"] += 45
    if torso >= 18:
        scores["row"] += 25
    if elbow >= 40:
        scores["row"] += 20
    if not hand_over_head:
        scores["row"] += 10

    # 弯举：手纵向抬起、肘角变化大、手不高于肩
    curl_base = 0.0
    if ratio >= 1.0:
        curl_base += 35
    if elbow >= 50:
        curl_base += 30
    if not hand_over_head:
        curl_base += 20
    if torso <= 20:
        curl_base += 15
    # 两种弯举几何上几乎一样，按幅度粗略区分；分不开就给杠铃版
    scores["curl_barbell"] = curl_base + (5 if elbow >= 80 else 0)
    scores["curl_cable"] = curl_base + (5 if elbow < 80 else 0)

    ranked = sorted(scores.items(), key=lambda kv: -kv[1])
    top, top_score = ranked[0]
    second = ranked[1][1] if len(ranked) > 1 else 0

    # 置信度：看领先多少，并压到 0-100
    lead = max(0.0, top_score - second)
    confidence = int(min(99, max(30, 40 + lead * 1.4)))

    # 两个弯举分不开时，合并说法：不假装能分辨
    ambiguous = None
    if top.startswith("curl") and lead < 10:
        ambiguous = "两种弯举的几何特征几乎一样，按站姿杠铃弯举处理，可在报告里切换。"

    return {
        "action": top,
        "name": NAMES.get(top, top),
        "confidence": confidence,
        "alternatives": [{"action": a, "name": NAMES[a], "score": round(s, 1)} for a, s in ranked[1:3]],
        "scores": {k: round(v, 1) for k, v in scores.items()},
        "ambiguous": ambiguous,
    }


def features(rows: list[dict[str, Any]], side_key: str, hand_dx: float, hand_dy: float,
             torso_range: float, height: float) -> dict[str, Any]:
    """从逐帧数据里抽识别用的特征。"""
    flex = [r["flex_" + side_key] for r in rows]
    shf = [r["shf_" + side_key] for r in rows]
    wy = [r["wy" + side_key] for r in rows]

    # 肩、髋的高度从原始关键点取，统一除以画面高度归一化
    sh_ys, hip_ys = [], []
    for r in rows:
        pts = r["pts"]
        sh_ys.append((pts[11][1] + pts[12][1]) / 2 / height)
        hip_ys.append((pts[23][1] + pts[24][1]) / 2 / height)

    wrist_min = min(wy)
    shoulder_mean = sum(sh_ys) / len(sh_ys)
    hip_mean = sum(hip_ys) / len(hip_ys)

    return {
        "elbow_range": max(flex) - min(flex),
        "shf_range": max(shf) - min(shf),
        "torso_range": torso_range,
        "hand_vertical_ratio": hand_dy / max(hand_dx, 1e-4),
        # 归一化坐标 y 向下：手腕 y 比肩小 = 手比肩高
        "hand_above_shoulder": bool(wrist_min < shoulder_mean - 0.05),
        "hand_below_hip": bool(max(wy) > hip_mean),
    }