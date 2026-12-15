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
