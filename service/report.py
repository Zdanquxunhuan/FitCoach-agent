"""Turn metrics into a coach-readable report.

No LLM: every sentence is selected by a rule from the measured values, so the
same video always produces the same report.

The profile is chosen by the action the user picked. A row is not judged by
curl standards: the thresholds and the sentences differ per action.
"""
from __future__ import annotations

from statistics import median
from typing import Any

GRADE_ORDER = {"待改善": 0, "轻微问题": 1, "待确认": 2, "较好": 3, "良好": 4}


def _grade(value: float, good: float, ok: float, invert: bool = False) -> str:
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


def _check(label: str, grade: str, detail: str) -> dict[str, str]:
    return {"label": label, "grade": grade, "detail": detail}


def _curl_checks(m: dict[str, Any]) -> list[dict[str, str]]:
    bottom = m["bottom_flex"] if m["bottom_flex"] is not None else 90
    top = m["top_flex"] or 0
    torso = m["torso_range"]
    swing = m["shoulder_swing"]
    downs = [r.get("down_s") for r in m["reps"] if r.get("down_s")]
    cable = m["action"] == "curl_cable"
    bottom_good, bottom_ok = (20, 35) if cable else (15, 30)
    checks = [
        _check("躯干稳定性", _grade(torso, 6, 10),
               "没有明显的腰部后仰借力" if torso <= 10 else f"躯干前后摆动约 {torso:.0f}°，有借力倾向"),
        _check("手肘稳定性", _grade(swing, 12, 20),
               "上臂基本保持在身体两侧" if swing <= 20 else f"上臂前后摆动约 {swing:.0f}°，有向前抬肘"),
        _check("顶部动作幅度", _grade(top, 130, 115, invert=True),
               "能够完成较充分的屈肘" if top >= 115 else "顶端没有收满，最后一段行程丢失"),
        _check("底部动作幅度", _grade(bottom, bottom_good, bottom_ok),
               ("手臂伸展到位" if bottom <= bottom_ok else "行程缩得太短，底部没被拉长")
               if cable else
               ("手臂基本伸展到位" if bottom <= bottom_ok else "手臂尚未充分伸展就开始下一次弯举")),
    ]
    if downs:
        avg_down = sum(downs) / len(downs)
        checks.append(_check("离心控制", _grade(avg_down, 1.3, 1.0, invert=True),
                             "下放节奏可控" if avg_down >= 1.0 else "下放速度偏快，离心阶段偏短"))
    else:
        checks.append(_check("离心控制", "待确认", "片尾截断，没有测到完整的下放阶段"))
    checks.append(_check("头颈姿态", "待确认", "单侧 2D 判断不可靠，本次不评"))
    checks.append(_check("手腕稳定性", "待确认", "受握杆遮挡和视频清晰度限制"))
    checks.append(_check("左右对称性", "待确认", "单侧拍摄无法充分判断"))
    return checks


def _pulldown_checks(m: dict[str, Any]) -> list[dict[str, str]]:
    bottom = m["bottom_flex"] if m["bottom_flex"] is not None else 90
    top = m["top_flex"] or 0
    torso = m["torso_range"]
    downs = [r.get("down_s") for r in m["reps"] if r.get("down_s")]
    checks = [
        _check("拉到位幅度", _grade(top, 110, 90, invert=True),
               "屈肘幅度中位数达到参考值" if top >= 90 else "屈肘幅度中位数低于参考值"),
        _check("放到底幅度", _grade(bottom, 20, 35),
               "手臂能充分放回去" if bottom <= 35 else "手臂没有完全放回去，背阔肌没被拉长"),
        _check("躯干稳定性", _grade(torso, 12, 22),
               "躯干基本稳定" if torso <= 22 else f"躯干后仰约 {torso:.0f}°，在用体重下拉"),
    ]
    if downs:
        avg_down = sum(downs) / len(downs)
        checks.append(_check("离心控制", _grade(avg_down, 1.2, 0.9, invert=True),
                             "回放节奏可控" if avg_down >= 0.9 else "回放速度偏快，离心阶段偏短"))
    else:
        checks.append(_check("离心控制", "待确认", "片尾截断，没有测到完整的回放阶段"))
    checks.append(_check("肩胛活动", "待确认", "单侧 2D 无法判断是否耸肩"))
    checks.append(_check("左右对称性", "待确认", "单侧拍摄无法充分判断"))
    return checks


def _row_checks(m: dict[str, Any]) -> list[dict[str, str]]:
    reps = m["reps"]
    specs = [
        ("拉到位幅度", "top", 100, 85, True, "峰值屈肘", "°"),
        ("放到底幅度", "bottom", 20, 35, False, "起始屈肘", "°"),
        ("躯干稳定性", "torso", 12, 25, False, "躯干摆幅", "°"),
        ("离心控制", "down_s", 1.2, 0.9, True, "回放时长", " 秒"),
    ]
    checks = []
    for r in reps:
        r["flags"] = []
    for label, key, good, ok, invert, desc, unit in specs:
        values = []
        bad = []
        for i, r in enumerate(reps, 1):
            value = r.get(key)
            if value is None:
                continue
            values.append(value)
            if _grade(value, good, ok, invert) == "待改善":
                bad.append(i)
                r["flags"].append(label)
        if not values or (key == "torso" and len(values) < 2):
            checks.append(_check(label, "待确认", "请让肩和髋同时入镜，至少拍清两次完整动作"))
            continue
        mid = median(values)
        grade = _grade(mid, good, ok, invert)
        if bad:
            grade = "待改善" if len(bad)*2 >= len(values) else "较好"
        detail = f"{desc}中位数 {mid:g}{unit} · 可评 {len(values)}/{len(reps)} 次"
        if bad:
            detail += " · 第 " + "、".join(map(str,bad)) + " 次需关注"
        checks.append(dict(_check(label,grade,detail), evidence=bad))
    checks.extend([_check("肩胛活动","待确认","单机位未测量肩胛活动"),
                   _check("左右对称性","待确认","仅分析较清晰的一侧")])
    return checks


def _reverse_fly_checks(m: dict[str, Any]) -> list[dict[str, str]]:
    """龙门架站姿反向飞鸟：主信号是肩部开合，不是肘角。"""
    torso = m["torso_range"]
    downs = [r.get("down_s") for r in m["reps"] if r.get("down_s")]
    checks = [
        _check("打开幅度", "待确认", "二维手腕轨迹无法测量水平打开幅度"),
        _check("回位幅度", "待确认", "只能确认往返，不能判断回位是否充分"),
        _check("躯干稳定性", _grade(torso, 12, 22),
               "躯干基本稳定" if torso <= 22 else f"躯干前后晃动约 {torso:.0f}°，在用身体甩"),
    ]
    if downs:
        avg_down = sum(downs) / len(downs)
        checks.append(_check("离心控制", _grade(avg_down, 1.2, 0.9, invert=True),
                             "回位节奏可控" if avg_down >= 0.9 else "回位速度偏快，离心阶段偏短"))
    else:
        checks.append(_check("离心控制", "待确认", "片尾截断，没有测到完整的回位阶段"))
    checks.append(_check("肩胛活动", "待确认", "单侧 2D 无法判断肩胛是否下沉"))
    checks.append(_check("左右对称性", "待确认", "单侧拍摄无法充分判断"))
    return checks


PROFILES: dict[str, dict[str, Any]] = {
    "curl_barbell": {
        "name": "站姿杠铃弯举",
        "en": "Standing Barbell Curl",
        "primary": "肱二头肌",
        "secondary": "肱肌、肱桡肌",
        "checks": _curl_checks,
        "issue_specs": {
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
        },
        "final_noun": "弯举",
    },
    "curl_cable": {
        "name": "绳索弯举",
        "en": "Cable Curl",
        "primary": "肱二头肌",
        "secondary": "肱肌、肱桡肌",
        "checks": _curl_checks,
        "issue_specs": {
            "底部动作幅度": (
                "底部行程缩得太短",
                "绳索在底部仍然有张力，所以不需要像杠铃那样完全伸直，但也不能每次都在半路折返。",
                "让手臂回到接近伸直的位置再起，肘关节留一点点角度就行。",
            ),
            "离心控制": (
                "离心阶段速度偏快",
                "每次回放大约只有 0.7–0.8 秒，绳索的持续张力没被利用。",
                "用 2 秒左右控制回放，绳索在全程都有张力，慢下来才吃得到。",
            ),
            "躯干稳定性": (
                "躯干有后仰借力的倾向",
                "发力时上身向后仰，靠体重把滑轮重量带起来。",
                "把背贴住柱子站直，只让肘关节动。",
            ),
            "手肘稳定性": (
                "上臂有向前抬肘",
                "发力时上臂离开身体两侧，肩在替二头分担。",
                "让手肘固定在身体两侧，只做屈伸。",
            ),
            "顶部动作幅度": (
                "顶部没有收满",
                "顶端屈肘还差一截，峰值张力时间偏短。",
                "想象把小臂往肩上挤，挤到不能再挤再放下。",
            ),
        },
        "final_noun": "弯举",
    },
    "reverse_fly": {
        "name": "龙门架站姿反向飞鸟",
        "en": "Cable Standing Reverse Fly",
        "primary": "三角肌后束",
        "secondary": "菱形肌、斜方肌中下部",
        "checks": _reverse_fly_checks,
        "issue_specs": {
            "打开幅度": (
                "打开幅度不足",
                "手臂没有打开到接近水平，后束的行程被压缩。",
                "把手臂向两侧打开到与肩同高，想象用肘尖往外推。",
            ),
            "回位幅度": (
                "回位没收回来",
                "回到起始位置时手臂还留在身体两侧，行程被截短。",
                "让手柄回到身前、双臂接近并拢再打开。",
            ),
            "躯干稳定性": (
                "躯干晃动借力",
                "打开时上身前后晃，靠身体把重量甩出去。",
                "把胸口固定住，只让手臂做横向打开。",
            ),
            "离心控制": (
                "回位速度偏快",
                "重量被快速放回，离心阶段没被控制。",
                "用 2 秒控制回位，让后束持续吃力。",
            ),
        },
        "final_noun": "反向飞鸟",
    },
    "pulldown": {
        "name": "高位下拉",
        "en": "Independent-Arm Lat Pulldown",
        "primary": "背阔肌",
        "secondary": "大圆肌、菱形肌、肱二头肌",
        "checks": _pulldown_checks,
        "issue_specs": {
            "拉到位幅度": (
                "没有拉到上胸",
                "横杆停在下巴或更高处就回去了，背阔肌没有完成完整收缩。",
                "拉到锁骨附近再回放，想着用肘尖向下插口袋。",
            ),
            "放到底幅度": (
                "手臂没有完全放回去",
                "回放时手臂还没伸直就下拉，背阔肌没被充分拉长。",
                "让它回到手臂接近伸直、肩胛自然上提的位置再拉。",
            ),
            "躯干稳定性": (
                "躯干后仰借力",
                "下拉时上身明显后倒，靠着体重把重量拉下来。",
                "把上身固定在轻微前倾的位置，只让手臂做下拉。",
            ),
            "离心控制": (
                "回放速度偏快",
                "重量被快速放回，离心阶段没被控制。",
                "用 2 秒控制回放，让背阔肌全程吃力。",
            ),
        },
        "final_noun": "下拉",
    },
    "row": {
        "name": "坐姿划船",
        "en": "Seated Cable Row",
        "primary": "背阔肌",
        "secondary": "菱形肌、斜方肌中下部、肱二头肌",
        "checks": _row_checks,
        "issue_specs": {
            "躯干稳定性": (
                "躯干前后摆动借力",
                "每次发力时上身明显后仰，回放时又前倾，行程有一半是身体晃出来的。",
                "把胸口固定住，只让手臂做前后移动；宁可减重量，也不要靠上身。",
            ),
            "拉到位幅度": (
                "没有拉到腹部",
                "行程在半路就回放了，背阔肌没有完成完整收缩。",
                "拉到把手贴近腹部再回放，想象是用肘尖往后顶。",
            ),
            "放到底幅度": (
                "手臂没有完全放出去",
                "回放时手臂还没伸直就开始下一次，肌肉没有充分拉长。",
                "让它回到手臂接近伸直的位置，肩胛自然前伸，再拉回来。",
            ),
            "手肘稳定性": (
                "上臂大幅前后摆动",
                "发力靠手臂甩动多于背部带动。",
                "先沉肩，再让肘部贴着身体往后走，手只是钩住把手。",
            ),
            "离心控制": (
                "回放速度偏快",
                "重量被快速放回去，离心阶段没被控制。",
                "用 1.5–2 秒控制回放，让背阔肌持续吃力。",
            ),
        },
        "final_noun": "划船",
    },
}


def _press_report(m):
    from .classify import NAMES
    action, reps = m["action"], m["reps"]
    label = {"dip":"撑起","bench_press":"推起","pushdown":"下压"}[action]
    release = "回放" if action == "pushdown" else "下放"
    up = median(r["up_s"] for r in reps)
    down = median(r["down_s"] for r in reps)
    usable = [r["range_deg"] for r in reps if r.get("range_deg") is not None]
    checks = [dict(_check("动作节奏","已测量",f"中位数 · {label} {up:.2f} 秒 · {release} {down:.2f} 秒"),
                   display=f"{up:.2f}/{down:.2f} 秒"),
              _check("屈伸幅度","已测量" if usable else "待确认",
                     f"二维肘角变化中位数 {median(usable):.0f}° · 可评 {len(usable)}/{len(reps)} 次" if usable else "关节遮挡，无法稳定测量")]
    checks[1]["display"] = f"{median(usable):.0f}°" if usable else "待确认"
    for r in reps:
        r["flags"] = ["仅供节奏参考"] if r.get("timing_only") else []
    summary = f"完整往返 {len(reps)} 次，{label}中位时长 {up:.2f} 秒"
    return dict(action_name=NAMES[action],rep_count=len(reps),avg_rep_s=m["avg_rep_s"],
                summary=summary,final=summary,verdict="已观察到完整往返",checks=checks,
                issues=[], strengths=[],timeline=[],tempo={"up":f"{up:.2f} 秒","down":f"{down:.2f} 秒"},
                limitations=m["caveats"]+["仅记录往返与节奏，未验证器械、负重和动作标准度。"])


def build(m: dict[str, Any]) -> dict[str, Any]:
    from .classify import PRESS
    if m["action"] in PRESS:
        return _press_report(m)
    profile = PROFILES.get(m["action"], PROFILES["curl_barbell"])
    checks = profile["checks"](m)
    reps = m["reps"]
    for check in checks:
        if check["label"] == "躯干稳定性" and sum(r.get("torso") is not None for r in reps) < 2:
            check.update(grade="待确认", detail="至少需要两次肩髋清晰的完整动作")
    issues = []
    for c in sorted(checks, key=lambda c: GRADE_ORDER.get(c["grade"], 9)):
        if c["grade"] not in ("待改善", "轻微问题"):
            continue
        spec = profile["issue_specs"].get(c["label"])
        if not spec:
            continue
        title, _, advice = spec
        body = c["detail"]
        if m["action"] == "row":
            title = c["label"] + "需要关注"
            advice = {
                "拉到位幅度": "回看拉动末段，比较每次屈肘的终点",
                "放到底幅度": "回看起始位置，比较手臂伸展幅度",
                "躯干稳定性": "拉动时保持躯干平稳",
                "离心控制": "回放时放慢速度，保持节奏均匀",
            }.get(c["label"], advice)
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

    strengths = [f"{c['label']}：{c['detail']}" for c in checks if c["grade"] in ("良好", "较好")]

    timeline = []
    for i, r in enumerate(reps):
        timeline.append({"t": r.get("t_top"), "stage": f"第 {i + 1} 次发力顶点", "note": "手腕轨迹转折" if r["top"] is None else f"峰值 {r['top']}°"})
        if r.get("t_bottom_next") is not None:
            timeline.append({"t": r.get("t_bottom_next"), "stage": "回放到底", "note": f"回放 {r['down_s']} 秒"})

    verdict = "动作基本规范" if not issues else "存在优化空间"
    summary = _summary(profile, issues)
    final = _final(issues)
    if m["action"] == "reverse_fly" and not issues:
        verdict = "已观察到完整往返"
        summary = final = "可以查看本组节奏，水平打开幅度仍需确认。"

    return {
        "action_name": profile["name"],
        "action_en": profile["en"],
        "muscles": {"primary": profile["primary"], "secondary": profile["secondary"]},
        "verdict": verdict,
        "rep_count": m["rep_count"],
        "avg_rep_s": m.get("avg_rep_s"),
        "summary": summary,
        "checks": checks,
        "timeline": timeline,
        "issues": issues,
        "strengths": strengths,
        "tempo": {"up": f"{sum(r['up_s'] for r in reps)/len(reps):.2f} 秒",
                  "down": f"{sum(r['down_s'] for r in reps)/len(reps):.2f} 秒"},
        "weight_advice": (
            "暂时没有明显的降重必要。先尝试控制回放速度、增加底部伸展幅度；"
            "如果调整后不得不出现后仰、甩动或明显抬肘借力，再适当降低重量。"
        ),
        "limitations": list(m.get("caveats", []))
        + (["视频不足 5 秒，无法判断整组后期变化。"] if m["duration_s"] < 5 else [])
        + (["幅度根据二维屈肘角估算，未测量手柄与腹部的距离。"] if m["action"] == "row" else [])
        + [
            "单侧拍摄，无法准确判断双臂对称性。",
            "手腕与握杆细节受遮挡限制，未做判断。",
        ],
        "final": final,
    }


def _summary(profile, issues) -> str:
    if not issues:
        return f"这一组{profile['final_noun']}整体规范，没有观察到需要立刻纠正的问题，可以按当前方式继续练。"
    names = "、".join(i["title"] for i in issues[:2])
    return f"动作基础不错，主要问题是{names}。"


def _final(issues) -> str:
    if not issues:
        return "保持现在的节奏，注意每次都在自己能控制的重量下完成完整行程。"
    if len(issues) == 1:
        return f"这组不用大改，重点做好一件事——{issues[0]['title']}。"
    return f"这组不需要大改，重点做好两件事——{issues[0]['title']}，以及{issues[1]['title']}。"