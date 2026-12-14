"""按相对肩部的像素轨迹识别动作大类，器械由用户确认。"""
from __future__ import annotations

from typing import Any
import numpy as np

PRESS = ("pushdown", "dip", "bench_press")
ACTIONS = [*PRESS, "curl_barbell", "curl_cable", "row", "pulldown", "reverse_fly"]

NAMES = {
    "pushdown": "绳索下压",
    "dip": "双杠臂屈伸",
    "bench_press": "卧推",
    "curl_barbell": "站姿杠铃弯举",
    "curl_cable": "绳索弯举",
    "row": "坐姿划船",
    "pulldown": "高位下拉",
    "reverse_fly": "龙门架站姿反向飞鸟",
}


def features(rows, side):
    """同一尺度下的位移和高度。用分位数减小偶发错点的影响。"""
    pts = np.asarray([r["pts"] for r in rows])
    shoulder = pts[:, 11:13].mean(axis=1)
    hip = pts[:, 23:25].mean(axis=1)
    scale = max(1., float(np.median(np.linalg.norm(hip - shoulder, axis=1))))
    offset = int(side == "r")
    wrist = (pts[:, 15 + offset] - shoulder) / scale
    elbow = (pts[:, 13 + offset] - shoulder) / scale

    def span(values):
        lo, hi = np.percentile(values, [10, 90])
        return float(hi - lo)

    dx, dy = span(wrist[:, 0]), span(wrist[:, 1])
    both = [i for i,r in enumerate(rows) if min(r["vis_l"], r["vis_r"]) >= .55]
    spread = np.abs(pts[:, 15, 0] - pts[:, 16, 0]) / scale
    width = np.abs(pts[:, 11, 0] - pts[:, 12, 0]) / scale
    frontal = (len(both) >= .65 * len(rows) and np.median(width[both]) > .35
               and span(spread[both]) > .6 and np.percentile(spread[both], 90) > 1.)
    flex = np.array([r["flex_" + side] for r in rows])
    times = np.array([r["t"] for r in rows])
    # Estimate phase speeds over short intervals rather than frame noise.
    stride = max(1, int(round(.15 / max(.01, np.median(np.diff(times))))))
    speed = (flex[stride:] - flex[:-stride]) / np.maximum(.01, times[stride:] - times[:-stride])
    extension, flexion = -speed[speed < -35], speed[speed > 35]
    faster_extension = (min(len(extension), len(flexion)) >= 4
                        and np.median(extension) > np.median(flexion)*1.15)
    return dict(
        horizontal=float(np.median(abs(hip[:,0]-shoulder[:,0])) / scale),
        hand_motion=span(pts[:,15+offset,1])/scale,
        body_motion=span(shoulder[:,1])/scale,
        extension_dominant=bool(faster_extension and np.percentile(flex,10)<35),
        elbow_range=span([r["flex_" + side] for r in rows]),
        shoulder_range=span([r["shf_" + side] for r in rows]),
        torso_range=span([r["signed"] for r in rows if r["hips"] >= .55])
                    if sum(r["hips"] >= .55 for r in rows) >= .7 * len(rows) else None,
        dx=dx, dy=dy, hand_vertical_ratio=dy/max(dx, .01),
        wrist_high=float(np.percentile(wrist[:, 1], 10)),
        wrist_low=float(np.percentile(wrist[:, 1], 90)),
        elbow_height=float(np.median(elbow[:, 1])),
        elbow_travel=span(elbow[:, 1]),
        frontal_spread=bool(frontal), scale=scale,
    )


def classify(f: dict[str, Any]) -> dict[str, Any]:
    # 分值只表示规则支持程度，不是校准后的概率。
    bend = f["elbow_range"]
    swing = f["shoulder_range"]
    dx, dy = f["dx"], f["dy"]
    high, low = f["wrist_high"], f["wrist_low"]
    scores = dict.fromkeys(ACTIONS, 0)
    if f["horizontal"] > .72 and high < -.45 and dy > .4 and bend > 35:
        scores["bench_press"] = 90
    elif (f["body_motion"] > .25 and f["hand_motion"] < .16 and high > .15
          and swing > 32 and bend > 35):
        scores["dip"] = 90
    elif high < -.35 and dy > .35 and f["elbow_travel"] > .22 and bend > 25:
        scores["pulldown"] = 90
    # 侧拍时手臂朝向镜头，二维屈肘角可能剧烈变化。
    if low < .35 and high > -.4 and f["elbow_height"] < .38 and (
            f["frontal_spread"] or (dx > .35 and dx > 1.4*dy and swing > 18)):
        scores["reverse_fly"] = 90 if f["frontal_spread"] else 75
    if bend > 25 and low > .35 and high > -.3:
        moving = (f["torso_range"] or 0) >= 15
        if dx > .2 and (dx > dy or (moving and swing > 20) or high > .65):
            scores["row"] = 85
        if dy > .25 and dy > dx and swing < 40 and high < .65:
            scores["curl_barbell"] = scores["curl_cable"] = 70 if moving else 85

    if scores["curl_barbell"] and f["extension_dominant"]:
        scores["pushdown"] = 88

    ranked = sorted(scores, key=scores.get, reverse=True)
    top = ranked[0] if scores[ranked[0]] else "unknown"
    curl = top.startswith("curl")
    note = None
    if top == "pushdown":
        note = "伸肘较快，疑似下压。请核对拉索是否来自上方，若从下方向上拉，请改选弯举。"
    elif curl:
        note = "已识别为弯举，请确认器械。"
    elif top == "reverse_fly" and not f["frontal_spread"]:
        note = "疑似反向飞鸟，请核对动作。侧面只能观察往返，无法判断打开幅度。"
    # 保留旧接口的候选键，弯举两种器械同分，确认前仅展示 family。
    return dict(action=top, family="curl" if curl else top, name="弯举" if curl else NAMES.get(top, "无法确认"),
                confidence=scores.get(top, 0), scores=scores, ambiguous=note,
                alternatives=[dict(action=a, name=NAMES[a], score=scores[a])
                              for a in ranked[1:3] if scores[a]])


def fly_signal(rows, side, f):
    """用于找转折点的二维投影，单位为躯干长度百分比，不是关节角。"""
    for row in rows:
        p = row["pts"]
        if f["frontal_spread"]:
            travel = abs(p[15][0] - p[16][0])
            row["fly_vis"] = min(row["vis_l"], row["vis_r"])
        else:
            # 侧拍时手在身前最远，打开时投影靠近肩部。
            travel = -abs(p[15 + int(side == "r")][0] - (p[11][0]+p[12][0])/2)
            row["fly_vis"] = row["vis_" + side]
        row["fly"] = 100 * travel / f["scale"]
