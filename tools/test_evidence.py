import base64
import unittest
from unittest.mock import patch

import cv2
import numpy as np

from service.evidence import extract


class EvidenceTest(unittest.TestCase):
    def test_source_frame_number_with_gaps_and_cropped_joints(self):
        rows = []
        for i in range(9):
            pts = [(80,80)] * 33
            pts[13], pts[15], pts[23] = (95,85), (110+i,80), (80,130)
            rows.append(dict(idx=i, frame=i*2+1, t=i/8, pts=pts, hips=1, vis_l=1))
        reps = [dict(i1=0,i2=8,t_top=0,down_s=1)]
        with patch("service.evidence.cv2.VideoCapture") as video:
            cap = video.return_value
            cap.retrieve.side_effect = lambda: (True,np.full((160,160,3),cap.grab.call_count*10,np.uint8))
            result = extract("mock",rows,"l",reps)
            cap.release.assert_called_once()
        frame = result["frames"]["halfSecond"]
        self.assertEqual(frame["elapsed"],.5)
        pixels = cv2.imdecode(np.frombuffer(base64.b64decode(frame["jpeg"]),np.uint8),1)
        self.assertEqual(pixels.shape,(384,384,3))
        self.assertAlmostEqual(int(pixels[0,0,0]),100,delta=2)
        self.assertGreater(int(pixels[:,:,2].max()),200)

    def test_missing_peak_does_not_generate_artificial_evidence(self):
        rows = [dict(idx=0,vis_r=0),dict(idx=1,vis_r=1)]
        self.assertIsNone(extract("missing",rows,"r",[dict(i1=0,i2=1,down_s=1)]))
