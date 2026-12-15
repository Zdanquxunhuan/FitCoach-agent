import unittest
from unittest.mock import patch
from fastapi import HTTPException
import review_api as api


class DurationTests(unittest.TestCase):
    @patch('review_api.subprocess.check_output')
    def test_boundary(self, probe):
        probe.return_value = '{"format":{"duration":"10.000"},"streams":[{"duration":"10"}]}'
        api.check_duration('clip.mp4')
        probe.return_value = '{"format":{"duration":"10.001"},"streams":[{"duration":"10"}]}'
        with self.assertRaises(HTTPException) as err:
            api.check_duration('clip.mp4')
        self.assertEqual(err.exception.status_code, 422)


class ExtractionTests(unittest.TestCase):
    @patch('review_api.vlm.analyze')
    @patch('review_api.check_duration')
    @patch('review_api.subprocess.run')
    @patch('review_api.subprocess.check_output')
    def test_frame_sync_and_error_reporting(self, probe, run, duration, analyze):
        from io import BytesIO
        import subprocess

        probe.return_value = '{"frames":[{"best_effort_timestamp_time":"0"},' \
                             '{"best_effort_timestamp_time":"0.5"},{"best_effort_timestamp_time":"1"}]}'
        run.side_effect = subprocess.CalledProcessError(1, ['ffmpeg'])
        with self.assertRaises(HTTPException) as err:
            api.review(api.UploadFile(file=BytesIO(b'clip')), '绳索下拉', 'confirm')
        args = run.call_args.args[0]
        self.assertNotIn('-vsync', args)
        self.assertEqual(args[args.index('-fps_mode') + 1], 'passthrough')
        self.assertEqual(err.exception.status_code, 500)
        self.assertIn('抽帧失败', err.exception.detail)
        self.assertFalse(api.busy.locked())
        analyze.assert_not_called()
