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

    def test_bench_and_dip_have_distinct_reference_frames(self):
        rows = trajectory((0,-1,-.5,10,15),(.1,0,.2,120,130))
        for r in rows:
            for j in (23,24):
                r["pts"][j] = (r["pts"][11][0]+100,50)
        self.assertEqual(classify(features(rows,"l"))["family"],"bench_press")
        rows = trajectory((.1,1,.5,10,15),(.1,.45,0,120,130))
        for r in rows:
            travel = 150-r["pts"][15][1]
            for j in range(len(r["pts"])):
                x,y = r["pts"][j]
                r["pts"][j] = x,y+travel
        self.assertEqual(classify(features(rows,"l"))["family"],"dip")

    def test_press_timing_preserves_lowering_order(self):
        rows = trajectory((0,-1,-.5,10,15),(.1,0,.2,120,130))
        for r in rows:
            r["t"] = r["idx"]/20 if r["idx"] <= 20 else 1+(r["idx"]-20)/40
        rows[12]["vis_l"] = .5
        reps, _ = segment(rows, "l", action="bench_press")
        self.assertEqual(len(reps),1)
        self.assertTrue(reps[0]["timing_only"])
        self.assertGreater(reps[0]["down_s"],reps[0]["up_s"])
        reps, _ = segment(rows, "l", action="dip")
        self.assertTrue(reps[0]["lower_first"])
        self.assertGreater(reps[0]["down_s"],reps[0]["up_s"])

    def test_pushdown_begins_with_extension(self):
        rows = trajectory((.3,.2,.6,110,170),(.6,1,.6,10,155))
        reps, _ = segment(rows,"l",action="pushdown")
        self.assertEqual(len(reps),1)
        self.assertAlmostEqual(reps[0]["t_top"],1,delta=.1)

    def test_press_compare_reports_measurements_without_grade(self):
        from service.compare import compare
        def one(seconds):
            reps = [dict(range_deg=72.2, up_s=.7, down_s=seconds)]
            report = build(dict(action="dip", reps=reps, avg_rep_s=seconds+.7, caveats=[]))
            return dict(report=report,action="dip",rep_count=1,video={"duration_s":3},
                        quality={"side":"left","visibility":.75})
        result = compare(one(.8),one(1.2))
        self.assertTrue(result["simple"]["measured"])
        self.assertEqual(result["counts"]["improved"],0)
        self.assertEqual(result["simple"]["rows"][0]["after"],"0.70/1.20 秒")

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
