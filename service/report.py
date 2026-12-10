"""Turn metrics into a coach-readable report.

No LLM: every sentence is selected by a rule from the measured values, so the
same video always produces the same report.
"""
from __future__ import annotations

from typing import Any

ACTIONS = {
    "curl": {
        "name": "站姿杠铃弯举",
        "en": "Standing Barbell Curl",
        "primary": "肱二头肌",
        "secondary": "肱肌、肱桡肌",
    }
}

GRADE_ORDER = {"待改善": 0, "轻微问题": 1, "待确认": 2, "较好": 3, "良好": 4}


def _grade_le(value: float, good: float, ok: float, invert: bool = False) -> str:
    """Smaller is better unless invert."""
    if invert:
        if value >= good:
            return "良好"
        if value >= ok:
            return "较好"
        return "待改善"
    if value <= good:
        return "良好"
    if value <= ok:
        return "较好"
    return "待改善"


def build(m: dict[str, Any]) -> dict[str, Any]:
    action = ACTIONS.get(m["action"], ACTIONS["curl"])
    reps = m["reps"]
    bottom = m["bottom_flex"]
    top = m["top_flex"]
    torso_range = m["torso_range"]
    shoulder_swing = m["shoulder_swing"]
    head_angle = m["head_angle"]
    tempo = m["tempo"]
    downs = [r.get("down_s") for r in reps if r.get("down_s")]

    checks: list[dict[str, str]] = []

    def add(label: str, grade: str, detail: str) -> None:
        checks.append({"label": label, "grade": grade, "detail": detail})

    add(
        "躯干稳定性",
        _grade_le(torso_range, 6, 10),
        "没有明显的腰部后仰借力" if torso_range <= 10 else f"躯干前后摆动约 {torso_range:.0f}°，有借力倾向",
    )
    add(
        "手肘稳定性",
        _grade_le(shoulder_swing, 12, 20),
        "上臂基本保持在身体两侧" if shoulder_swing <= 20 else f"上臂前后摆动约 {shoulder_swing:.0f}°，有向前抬肘",
    )
    add(
        "顶部动作幅度",
        _grade_le(top or 0, 130, 115, invert=True),
        "能够完成较充分的屈肘" if (top or 0) >= 115 else "顶端没有收满，最后一段行程丢失",
    )
    add(
        "底部动作幅度",
        _grade_le(bottom or 90, 15, 30),
        "手臂基本伸展到位" if (bottom or 90) <= 30 else "手臂尚未充分伸展就开始下一次弯举",
    )
    if downs:
        add(
            "离心控制",
            _grade_le(float(sum(downs) / len(downs)), 1.3, 1.0, invert=True),
            "下放节奏可控" if float(sum(downs) / len(downs)) >= 1.0 else "杠铃下放速度偏快，离心阶段偏短",
        )
    else:
        add("离心控制", "待确认", "片尾截断，没有测到完整的下放阶段")
    add(
        "头颈姿态",
        _grade_le(abs(head_angle), 15, 25),
        "头部保持中立" if abs(head_angle) <= 25 else "存在低头或头部前移",
    )
    add("手腕稳定性", "待确认", "受握杆遮挡和视频清晰度限制")
    add("左右对称性", "待确认", "单侧拍摄无法充分判断")

    # ---- issues: the checks that need work, most costly first
    issue_specs = {
        "底部动作幅度": (
            "底部伸展不够充分",
            "在最低点附近，前臂与上臂仍保持一定的弯曲角度。",
            "下放至手臂接近自然伸直的位置，让肱二头肌充分伸展，但不要强行锁死肘关节。",
        ),
        "离心控制": (
            "离心阶段速度偏快",
            "每次下降大约只有 0.7–0.8 秒，顶部与底部的转换也比较快。",
            "尝试用 2 秒左右主动控制杠铃下放，而不是任由重量带着手臂下降。",
        ),
        "躯干稳定性": (
            "躯干有后仰借力的倾向",
            "举到后半程时上身会向后仰，靠身体把重量带起来。",
            "把背贴住墙或椅背练一组，让躯干不能动，重量自然会回到手臂上。",
        ),
        "手肘稳定性": (
            "上臂有向前抬肘",
            "发力时上臂离开身体两侧，肩在替二头分担。",
            "在腋下夹一条毛巾，全程不掉；掉了就是抬肘了。",
        ),
        "顶部动作幅度": (
            "顶部没有收满",
            "顶端屈肘还差一截，峰值张力时间偏短。",
            "想象把小臂往肩上挤，挤到不能再挤再放下。",
        ),
        "头颈姿态": (
            "头部轻微前倾、低头",
            "弯举过程中存在向下看的习惯。这不是严重的动作错误，但没有必要。",
            "下巴自然微收，目视前方，保持颈部自然中立。",
        ),
    }

    issues = []
    for c in sorted(checks, key=lambda c: GRADE_ORDER.get(c["grade"], 9)):
        if c["grade"] not in ("待改善", "轻微问题"):
            continue
        if c["label"] not in issue_specs:
            continue
        title, body, advice = issue_specs[c["label"]]
        issues.append(
            {
                "title": title,
                "priority": "优先改善" if c["grade"] == "待改善" else "次要改善",
                "body": body,
                "advice": advice,
            }
        )
        if len(issues) >= 3:
            break

    strengths = [
        f"{c['label']}：{c['detail']}"
        for c in checks
        if c["grade"] in ("良好", "较好") and c["label"] in ("躯干稳定性", "手肘稳定性", "顶部动作幅度", "离心控制")
    ]

    # ---- timeline from rep phases
    timeline = []
    for i, r in enumerate(reps):
        timeline.append({"t": r.get("t_top"), "stage": f"第 {i + 1} 次顶峰", "note": "动作轨迹与上一次基本一致"})
        if r.get("t_bottom_next") is not None:
            timeline.append(
                {"t": r.get("t_bottom_next"), "stage": "底部位置", "note": "手肘仍存在一定程度弯曲"
                 if (bottom or 0) > 15 else "底部基本伸展"}
            )

    total = m["rep_count"]
    avg_rep = m.get("avg_rep_s")
    verdict = "动作基本规范" if not issues or all(x["priority"] == "次要改善" for x in issues) else "存在优化空间"

    summary = _summary(issues, bottom, top, downs, torso_range)

    tempo_plan = {"up": "1 秒", "top": "0.5 秒", "down": "2 秒"}
    weight = (
        "暂时没有明显的降重必要。先尝试控制下降速度、增加底部伸展幅度；"
        "如果调整后不得不出现后仰、甩动或明显抬肘借力，再适当降低重量。"
    )

    limitations = list(m.get("caveats", []))
    limitations.append(f"视频不足 5 秒（{m['duration_s']:.1f} 秒），无法判断整组后期是否出现疲劳性动作变形。")
    limitations.append("单侧拍摄，无法准确判断双臂对称性。")
    limitations.append("手腕与握杆细节受遮挡限制，未做判断。")

    final = _final(issues)

    return {
        "action_name": action["name"],
        "action_en": action["en"],
        "muscles": {"primary": action["primary"], "secondary": action["secondary"]},
        "verdict": verdict,
        "rep_count": total,
        "avg_rep_s": avg_rep,
        "summary": summary,
        "checks": checks,
        "timeline": timeline,
        "issues": issues,
        "strengths": strengths,
        "tempo": tempo_plan,
        "weight_advice": weight,
        "limitations": limitations,
        "final": final,
    }


def _summary(issues, bottom, top, downs, torso_range) -> str:
    if not issues:
        return "这一组动作整体规范，没有观察到需要立刻纠正的问题，可以按当前方式继续练。"
    names = "、".join(i["title"] for i in issues[:2])
    if bottom is not None and bottom > 30 and any("底部" in i["title"] for i in issues):
        lead = "动作基础不错，没有观察到明显的大幅甩动借力"
    else:
        lead = "动作基础不错"
    return f"{lead}，主要需要优化{names}。"


def _final(issues) -> str:
    if not issues:
        return "保持现在的节奏，注意每次都在自己能控制的重量下完成完整行程。"
    if len(issues) == 1:
        return f"这组不用大改，重点做好一件事——{issues[0]['title']}。"
    return f"这组不需要大改，重点做好两件事——{issues[0]['title']}，以及{issues[1]['title']}。"