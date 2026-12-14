import unittest

from service.classify import classify, features, fly_signal
from service.cycles import segment
from service.report import build


def trajectory(start, end, scale=100, side="l"):
    rows = []
    for i in range(41):
        t = 1 - abs(i - 20) / 20
        x, y, elbow, bend, swing = [a + (b-a)*t for a,b in zip(start,end)]
        pts = [(0, 0)] * 33
        # 模拟相机平移，腕部相对肩部的位移不变。
        for j, (px,py) in {11:(0,0),12:(0,0),23:(0,1),24:(0,1),
                           13:(0,elbow),14:(0,elbow),15:(x,y),16:(x,y)}.items():
            pts[j] = (scale*px + i*5, scale*py + 50)
        rows.append(dict(idx=i,t=i/20,pts=pts,vis_l=1,vis_r=1,hips=1,signed=0,
                         **{"flex_"+side:bend,"shf_"+side:swing}))
    return rows


class RecognitionTest(unittest.TestCase):
    def test_curl_does_not_infer_equipment_from_range_or_one_bad_frame(self):
        for peak in (88, 140):
            rows = trajectory((.3,1,.6,25,170),(.6,.2,.6,peak,155),50,"r")
            rows[2]["pts"][16] = (900,-500)
            d = classify(features(rows,"r"))
            self.assertEqual(d["family"], "curl")
            self.assertEqual(d["scores"]["curl_cable"], d["scores"]["curl_barbell"])
            self.assertTrue(d["ambiguous"])

    def test_row_and_pulldown(self):
        for action, start, end in [
            ("row", (1,.6,.3,10,105),(.2,.45,.6,100,170)),
            ("pulldown", (.4,-.9,-.4,15,35),(.6,.15,.4,115,140)),
        ]:
            self.assertEqual(classify(features(trajectory(start,end),"l"))["action"], action)

    def test_static_is_unknown(self):
        pose = (.2,.4,.3,40,80)
        self.assertEqual(classify(features(trajectory(pose,pose),"l"))["action"],"unknown")

    def test_fly_projection_is_not_an_angle(self):
        for frontal in (False,True):
            rows = trajectory((1,0,.1,10,90),(.05,.05,.1,150,165))
            if frontal:
                for row in rows:
                    p = row["pts"]
                    mid = p[11][0]
                    p[11], p[12] = (mid-30,50),(mid+30,50)
                    reach = 110 - (p[15][0]-mid)
                    p[15], p[16] = (mid-reach,50),(mid+reach,50)
            f = features(rows,"l")
            self.assertEqual(f["frontal_spread"],frontal)
            self.assertEqual(classify(f)["action"],"reverse_fly")
            fly_signal(rows,"l",f)
            reps, _ = segment(rows,"l",True)
            self.assertEqual(len(reps),1)
            self.assertIsNone(reps[0]["top"])
            report = build(dict(action="reverse_fly",reps=reps,rep_count=1,
                                duration_s=2,torso_range=0))
            self.assertEqual(report["checks"][0]["grade"],"待确认")
            self.assertNotIn("None°",str(report))
