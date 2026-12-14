"""Small annotated image crops for the device. Never retain source frames."""
import base64
import logging

import cv2
import numpy as np


def _render(frame, box, points, trace):
    x, y, size = box
    crop = frame[y:y+size, x:x+size]
    image = cv2.resize(crop, (384, 384), interpolation=cv2.INTER_LINEAR)

    def pixel(point):
        return tuple(map(int, np.rint((np.asarray(point) - [x, y]) * 384 / size)))

    # White outline remains visible against both clothing and gym equipment.
    for p in trace:
        cv2.circle(image, pixel(p), 5, (36, 51, 45), -1, cv2.LINE_AA)
        cv2.circle(image, pixel(p), 3, (54, 216, 255), -1, cv2.LINE_AA)
    joints = [pixel(p) for p in points]
    for width, color in [(8, (255,255,255)), (4, (135,119,0))]:
        cv2.polylines(image, [np.int32(joints)], False, color, width, cv2.LINE_AA)
    for i, point in enumerate(joints):
        cv2.circle(image, point, 11, (255,255,255), -1, cv2.LINE_AA)
        cv2.circle(image, point, 8, (0,136,255) if i == 2 else (135,119,0), -1, cv2.LINE_AA)
    ok, jpg = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 79])
    return base64.b64encode(jpg).decode("ascii") if ok else None


def extract(path, rows, side, reps):
    """Pick one complete rep near the median return duration; use source frame IDs."""
    median = np.median([r["down_s"] for r in reps])
    number, rep = min(enumerate(reps, 1), key=lambda pair: abs(pair[1]["down_s"] - median))
    if rep.get("lower_first"):
        start, end = rep["i0"], rep["i1"]
        rep = dict(rep, t_top=rep["t_start"])
    else:
        start, end = rep["i1"], rep["i2"]
    visible = [r for r in rows[start:end+1] if r["vis_"+side] >= .55]
    if not visible or visible[0]["idx"] != start or visible[-1]["idx"] != end:
        return None
    selected = {"peak": visible[0], "end": visible[-1]}
    for name, delay in (("early", .25), ("halfSecond", .5)):
        sample = min(visible, key=lambda r: abs(r["t"] - rep["t_top"] - delay))
        if abs(sample["t"] - rep["t_top"] - delay) <= .05 and sample is not visible[-1]:
            selected[name] = sample
    offset = int(side == "r")
    arm = [11+offset, 13+offset, 15+offset]
    points = [r["pts"][j] for r in selected.values() for j in arm]
    for r in selected.values():
        if r["hips"] >= .55:
            points.append(r["pts"][23+offset])
    lo, hi = np.min(points, axis=0), np.max(points, axis=0)
    center = (lo + hi) / 2
    cap = cv2.VideoCapture(path)
    frames = {}
    try:
        cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
        # Decode in sequence: seeking by timestamp can select a different frame on VFR.
        current = -1
        for name, row in sorted(selected.items(), key=lambda item: item[1]["frame"]):
            while current < row["frame"]:
                if not cap.grab():
                    return None
                current += 1
            ok, frame = cap.retrieve()
            if not ok:
                return None
            h, w = frame.shape[:2]
            size = min(w, h, max(32, int(max(hi-lo)*1.35)))
            x, y = map(int, np.clip(center-size/2, 0, [w-size,h-size]))
            joints = [row["pts"][j] for j in arm]
            if any(not (x <= a < x+size and y <= b < y+size) for a,b in joints):
                return None
            path_points = [r["pts"][arm[2]] for r in visible if r["t"] < row["t"]]
            trace = path_points[::max(1, (len(path_points)+11)//12)]
            jpg = _render(frame, (x,y,size), joints, trace)
            if not jpg:
                return None
            frames[name] = {"jpeg":jpg, "time":row["t"], "elapsed":round(row["t"]-rep["t_top"],3)}
    finally:
        cap.release()
    return {"rep":number, "frames":frames}


def optional_evidence(path, rows, side, reps):
    try:
        return extract(path, rows, side, reps)
    except (cv2.error, ValueError, OverflowError):
        logging.exception("Could not extract comparison crops")
        return None
