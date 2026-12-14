"""Segment visible movement into full cycles without joining occluded intervals."""
from statistics import median


def segment(rows, side, fly=False, action=None):
    signal = "fly" if fly else "flex_" + side
    visibility = "fly_vis" if fly else "vis_" + side
    # Bench wrists can be partly hidden by the weights. Lower-confidence
    # samples may support timing only, never an angle grade.
    bench = action == "bench_press"
    lower_first = action in ("dip", "bench_press")
    groups = []
    for row in rows:
        if row[visibility] < (0.42 if bench else 0.55):
            continue
        if not groups or row["t"] - groups[-1][-1]["t"] > 0.18:
            groups.append([])
        groups[-1].append(row)

    cycles, partial = [], 0
    for group in groups:
        if len(group) < 6:
            continue
        values = [r[signal] for r in group]
        if action == "pushdown":
            values = [180-v for v in values]
        x = [median(values[max(0,i-1):i+2]) for i in range(len(values))]
        start = peak = 0
        returning = False
        threshold = 30 if fly else 25
        for i, v in enumerate(x):
            if i < start:
                continue
            if not returning:
                if v < x[start]:
                    start = peak = i
                if v >= x[peak]:
                    peak = i
                if x[peak] - x[start] >= threshold:
                    returning = True
                continue
            if v >= x[peak]:
                peak = i
            # Wait for the trough or end of the visible interval.
            if x[peak] - v < max(threshold, 0.60 * (x[peak]-x[start])):
                continue
            end = i
            for j in range(i+1, len(x)):
                if x[j] > x[end] + 10:
                    break
                if x[j] < x[end]:
                    end = j
            a,b,c = (group[j]["t"] for j in (start,peak,end))
            if min(b-a,c-b) >= 0.16 and c-a >= 0.5:
                part = group[start:end+1]
                torsos = [r["signed"] for r in part if r["hips"] >= 0.55]
                stable = len(torsos) >= len(part)*0.85
                cycles.append(dict(t_start=a,t_top=b,t_bottom_next=c,
                    up_s=round(b-a,2),down_s=round(c-b,2),
                    bottom=None if fly else round(x[start],1),
                    top=None if fly else round(x[peak],1),
                    swing=round(max(r["shf_"+side] for r in part)-min(r["shf_"+side] for r in part),1),
                    torso=round(max(torsos)-min(torsos),1) if stable else None,
                    i0=group[start]["idx"],i1=group[peak]["idx"],i2=group[end]["idx"]))
                rep = cycles[-1]
                if lower_first:
                    rep["down_s"], rep["up_s"] = rep["up_s"], rep["down_s"]
                    rep["lower_first"] = True
                if bench and any(r[visibility] < .55 for r in part):
                    rep["timing_only"] = True
            returning = False
            start = peak = end
        partial += int(returning)
    return cycles, partial
