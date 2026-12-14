"""动作进化：把两次分析的结论按维度对比。

不重新发明判定：两次都走同一套 report.build，然后比较每条检查项的评价等级。
等级 → 分数 → 前后差值，得到「改善 / 保持 / 退步 / 待确认」。
"""
from __future__ import annotations

from typing import Any

# 评价等级的高低
GRADE_SCORE = {"良好": 3, "较好": 2, "待改善": 1, "轻微问题": 1, "待确认": 0}

# 维度 → 用户能看懂的一句话
SHORT = {
    "躯干稳定性": "躯干稳定",
    "手肘稳定性": "手肘稳定",
    "顶部动作幅度": "顶端幅度",
    "底部动作幅度": "底部幅度",
    "拉到位幅度": "拉到位幅度",
    "放到底幅度": "回到位幅度",
    "离心控制": "离心控制",
    "肩胛活动": "肩胛活动",
    "左右对称性": "左右对称性",
    "手腕稳定性": "手腕稳定",
    "头颈姿态": "头颈姿态",
}

# 维度 → 报告里的实测字段（用于显示「6.9° → 4.1°」这种具体变化）
VALUES = {
    "躯干稳定性": ("torso_range", "°", 1),
    "手肘稳定性": ("shoulder_swing", "°", 1),
    "底部动作幅度": ("bottom_flex", "°", 1),
    "顶部动作幅度": ("top_flex", "°", 1),
    "拉到位幅度": ("top_flex", "°", 1),
    "放到底幅度": ("bottom_flex", "°", 1),
    "离心控制": ("tempo", "", 2),
}

# 每类维度给出的下一次训练动作
ADVICE = {
    "底部动作幅度": "把底部放到接近伸直，停半秒再起",
    "顶部动作幅度": "顶端多收一点，到位后再放下",
    "拉到位幅度": "拉到上胸或腰腹再回放，别在半路折返",
    "放到底幅度": "让它回到手臂接近伸直的位置再拉",
    "离心控制": "把回放放慢到 2 秒",
    "躯干稳定性": "把上身固定住，只让手臂动",
    "手肘稳定性": "让手肘贴住身体，不要往前抬",
}


# 说人话：每个维度在每个等级下的短句（给简化视图用）
PLAIN = {
    "躯干稳定性": {"良好": "上身很稳", "较好": "上身基本稳", "待改善": "上身晃得比较多", "待确认": "看不出"},
    "手肘稳定性": {"良好": "手肘贴身", "较好": "手肘基本贴身", "待改善": "手肘往外跑", "待确认": "看不出"},
    "底部动作幅度": {"良好": "底部放到底了", "较好": "底部基本放到底", "待改善": "底部提前折返", "待确认": "看不出"},
    "顶部动作幅度": {"良好": "顶端收满了", "较好": "顶端基本收满", "待改善": "顶端没收满", "待确认": "看不出"},
    "拉到位幅度": {"良好": "拉到位了", "较好": "基本拉到位", "待改善": "没拉到身体", "待确认": "看不出"},
    "放到底幅度": {"良好": "手臂放到底", "较好": "基本放到底", "待改善": "手臂没收回去", "待确认": "看不出"},
    "离心控制": {"良好": "回放很稳", "较好": "回放基本稳", "待改善": "回放偏快", "待确认": "看不出"},
    "打开幅度": {"良好": "打开到位", "较好": "打开基本到位", "待改善": "没打开到位", "待确认": "看不出"},
    "回位幅度": {"良好": "回位到位", "较好": "回位基本到位", "待改善": "回位没收回来", "待确认": "看不出"},
}

# 结论句里怎么说这个维度
PHRASE = {
    "躯干稳定性": "上身更稳了",
    "手肘稳定性": "手肘更稳了",
    "底部动作幅度": "底部放得更开了",
    "顶部动作幅度": "顶端收得更满了",
    "拉到位幅度": "拉得更到位了",
    "放到底幅度": "回位更充分了",
    "离心控制": "回放更稳了",
    "打开幅度": "打开得更充分了",
    "回位幅度": "回位更充分了",
}


def _simple_view_safe(comparability: dict[str, Any], dimensions: list[dict[str, Any]],
                      after: dict[str, Any], next_goal: str) -> dict[str, Any]:
    """不可比时不硬给结论，只说明为什么。"""
    if not comparability["comparable"]:
        return {
            "lead": comparability["reasons"][0] if comparability["reasons"] else "这次没法直接对比",
            "rows": [],
            "cue": "先保证两次是同一个动作、同一机位，再传一次",
            "reason": "",
            "blocked": True,
        }
    view = _simple_view(dimensions, after, next_goal)
    view["blocked"] = False
    return view


def _plain(label: str, grade: str) -> str:
    return PLAIN.get(label, {}).get(grade, grade)


def _simple_view(dimensions: list[dict[str, Any]], after: dict[str, Any], next_goal: str) -> dict[str, Any]:
    """用户看得懂的对比：一句结论 + 两三行对比 + 下组只练一件事。"""
    improved = [d for d in dimensions if d["verdict"] == "改善"]
    regressed = [d for d in dimensions if d["verdict"] == "退步"]
    kept = [d for d in dimensions if d["verdict"] == "保持"]

    # 结论句：优先讲改善，其次讲退步
    if improved:
        lead = "这次，" + PHRASE.get(improved[0]["label"], improved[0]["short"] + "有变化") + "。"
    elif regressed:
        lead = "这次，" + regressed[0]["short"] + "比上次松了。"
    elif kept:
        lead = "这次和上次差不多，没明显变化。"
    else:
        lead = "两次差异不大，或视频不够清楚。"

    # 对比表：最多 3 行，先变化项，再补一条保持项做参照
    picked = (improved[:2] + regressed[:1])[:3]
    if len(picked) < 2 and kept:
        picked = picked + kept[: 2 - len(picked)]
    if not picked:
        picked = dimensions[:2]

    rows = [
        {
            "label": d["short"],
            "before": _plain(d["label"], d["before_grade"]),
            "after": _plain(d["label"], d["after_grade"]),
        }
        for d in picked
    ]

    # 原因：如果结论讲的是改善，就顺带说一句仍有问题的地方
    reason = ""
    if regressed:
        d = regressed[0]
        reason = f"{d['short']}这次反而松了：{_plain(d['label'], d['after_grade'])}。"
    elif kept:
        reason = f"{kept[0]['short']}还和上次一样：{_plain(kept[0]['label'], kept[0]['after_grade'])}。"

    return {"lead": lead, "rows": rows, "cue": next_goal, "reason": reason}


def _value_text(report: dict[str, Any], label: str) -> str | None:
    spec = VALUES.get(label)
    if not spec:
        return None
    key, unit, digits = spec
    v = (report.get("metrics") or {}).get(key)
    if v is None:
        return None
    return f"{round(float(v), digits)}{unit}"


def compare(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any]:
    """before / after 是两份 /api/v1/analyses 的返回。"""
    b_checks = {c["label"]: c for c in before["report"]["checks"]}
    a_checks = {c["label"]: c for c in after["report"]["checks"]}

    comparability = _comparability(before, after)
    dimensions = []
    counts = {"improved": 0, "kept": 0, "regressed": 0, "unknown": 0}

    for label, b in b_checks.items():
        a = a_checks.get(label)
        if not a:
            continue
        sb, sa = GRADE_SCORE.get(b["grade"], 0), GRADE_SCORE.get(a["grade"], 0)
        if not comparability["comparable"] or sb == 0 or sa == 0:
            verdict = "待确认"
            counts["unknown"] += 1
        elif sa > sb:
            verdict = "改善"
            counts["improved"] += 1
        elif sa == sb:
            verdict = "保持"
            counts["kept"] += 1
        else:
            verdict = "退步"
            counts["regressed"] += 1

        dimensions.append(
            {
                "label": label,
                "short": SHORT.get(label, label),
                "verdict": verdict,
                "before": b["detail"],
                "after": a["detail"],
                "before_value": _value_text(before, label),
                "after_value": _value_text(after, label),
                "before_grade": b["grade"],
                "after_grade": a["grade"],
            }
        )

    order = {"改善": 0, "退步": 1, "保持": 2, "待确认": 3}
    dimensions.sort(key=lambda d: order.get(d["verdict"], 9))

    headline, verdict_line = _headline(counts, len(dimensions))
    next_goal = _next_goal(after, dimensions)
    if not comparability["comparable"]:
        headline = verdict_line = comparability["reasons"][0]

    simple = _simple_view_safe(comparability, dimensions, after, next_goal)
    if comparability["comparable"] and any("display" in c for c in a_checks.values()):
        simple = dict(blocked=False, measured=True, lead="对照发力与回放时长，不评优劣",
                      cue="",rows=[dict(label=k, before=b_checks[k]["display"], after=c["display"])
                      for k,c in a_checks.items() if "display" in c and "display" in b_checks.get(k,{})])
    return {
        "action_name": after["report"]["action_name"],
        "counts": counts,
        "dimensions": dimensions,
        "headline": headline,
        "verdict_line": verdict_line,
        "next_goal": next_goal,
        "simple": simple,
        "summary": _summary(counts) if comparability["comparable"] else headline,
        "comparability": comparability,
        "before_meta": _meta(before),
        "after_meta": _meta(after),
        "keyframes": {
            "before": before.get("keyframes") or {},
            "after": after.get("keyframes") or {},
        },
    }


def _meta(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "reps": r["rep_count"],
        "duration_s": r["video"]["duration_s"],
        "side": r["quality"]["side"],
        "visibility": r["quality"]["visibility"],
    }


def _comparability(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any]:
    """两份视频能不能比。不能比时只描述差异，不下进步结论。"""
    reasons = []
    if before.get("action") and after.get("action") and before["action"] != after["action"]:
        reasons.append("两次选的不是同一个动作，没法逐项对比")
    if before["rep_count"] < 1 or after["rep_count"] < 1:
        reasons.append("至少有一段没切出完整重复")
    if min(before["quality"]["visibility"], after["quality"]["visibility"]) < 0.6:
        reasons.append("有一段的可见度偏低")

    if before.get("engine") != after.get("engine"):
        reasons.append("分析版本或姿态模型不同，请用同一版本重新分析")
    if any(r["report"].get("warning") for r in (before, after)):
        reasons.append("训练动作需要重新确认")
    if before["video"].get("md5") and before["video"]["md5"] == after["video"].get("md5"):
        reasons.append("两次选择的是同一视频")
    notes = []
    if before["quality"]["side"] != after["quality"]["side"]:
        reasons.append("两次可见侧不同，请使用同一侧拍摄")

    return {"comparable": not reasons, "reasons": reasons, "notes": notes}


def _headline(counts: dict[str, int], total: int) -> tuple[str, str]:
    if total == 0:
        return "两段视频没有可比的项目", "无法对比"
    if not counts["improved"] and not counts["regressed"]:
        return "两次表现基本持平", "基本持平"
    if counts["improved"] > counts["regressed"]:
        return "这次动作更稳了", "有可观察的进步"
    if counts["regressed"] > counts["improved"]:
        return "这次有几处需要留意", "出现退步"
    return "有进步，也有退步", "喜忧参半"


def _summary(counts: dict[str, int]) -> str:
    parts = []
    if counts["improved"]:
        parts.append(f"{counts['improved']} 项改善")
    if counts["kept"]:
        parts.append(f"{counts['kept']} 项保持")
    if counts["regressed"]:
        parts.append(f"{counts['regressed']} 项退步")
    if counts["unknown"]:
        parts.append(f"{counts['unknown']} 项待确认")
    return "、".join(parts) if parts else "没有可比的项目"


def _next_goal(after: dict[str, Any], dimensions: list[dict[str, Any]]) -> str:
    """下次只专注一件事：优先挑当前仍是「待改善」的维度。"""
    worst = next((c["label"] for c in after["report"]["checks"] if c["grade"] == "待改善"), None)
    if worst and worst in ADVICE:
        return ADVICE[worst]
    regressed = next((d for d in dimensions if d["verdict"] == "退步"), None)
    if regressed and regressed["label"] in ADVICE:
        return ADVICE[regressed["label"]]
    return "保持现在的节奏，下次继续完成完整行程。"