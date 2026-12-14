import unittest
from service.cycles import segment
from service.report import build
from service.compare import compare


def frames(values):
    return [dict(idx=i, t=i/10, vis_l=1, hips=1, signed=0,
                 flex_l=x, shf_l=x/2) for i,x in enumerate(values)]


class CycleTest(unittest.TestCase):
    def test_complete_and_truncated(self):
        group = frames([10,10,30,60,90,90,70,40,10,10,30,60,90,90,60])
        reps, partial = segment(group, "l")
        self.assertEqual((len(reps), partial), (1,1))
        self.assertLess(reps[0]["t_top"], reps[0]["t_bottom_next"])

    def test_occlusion(self):
        group = frames([10,10,30,60,90,90,70,40,10,10])
        group[4]["vis_l"] = group[5]["vis_l"] = 0
        self.assertFalse(segment(group,"l")[0])

    def test_per_rep_evidence(self):
        reps = [dict(top=t,bottom=10,up_s=1,down_s=1.4,torso=None) for t in (108,81,80)]
        result = build(dict(action="row",reps=reps,rep_count=3,avg_rep_s=2.4,duration_s=10))
        self.assertEqual(result["checks"][0]["evidence"],[2,3])
        self.assertEqual(result["checks"][2]["grade"],"待确认")
        self.assertNotIn("不足 5 秒",str(result))
        self.assertIn("第 2、3 次",result["issues"][0]["body"])

    def test_same_clip_never_awards_improvement(self):
        base = dict(action="row",rep_count=2,video=dict(md5="abc",duration_s=5),
                    quality=dict(visibility=1,side="left"),metrics={},
                    report=dict(action_name="坐姿划船",checks=[dict(label="躯干稳定性",grade="待改善",detail="")]))
        newer = dict(base,report=dict(action_name="坐姿划船",checks=[dict(label="躯干稳定性",grade="良好",detail="")]))
        result = compare(base,newer)
        self.assertTrue(result["simple"]["blocked"])
        self.assertEqual(result["counts"]["improved"],0)
