"""Segment visible movement into full cycles without joining occluded intervals."""
from statistics import median


def segment(rows, side, fly=False):
    signal = "fly" if fly else "flex_" + side
    visibility = "fly_vis" if fly else "vis_" + side
    groups = []
    for row in rows:
        if row[visibility] < 0.55:
            continue
        if not groups or row["t"] - groups[-1][-1]["t"] > 0.18:
            groups.append([])
        groups[-1].append(row)

    cycles, partial = [], 0
    for group in groups:
        if len(group) < 6:
            continue
        values = [r[signal] for r in group]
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
            while end + 1 < len(x) and x[end+1] <= x[end] + 2:
                end += 1
                if x[end] > min(x[i:end]) + 4:
                    break
            end = min(range(i,end+1), key=x.__getitem__)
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
            returning = False
            start = peak = end
        partial += int(returning)
    return cycles, partial
