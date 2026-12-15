import unittest
from unittest.mock import patch

import start_review as launcher


class StartupTests(unittest.TestCase):
    @patch('start_review.running', return_value=True)
    @patch('start_review.dependencies')
    def test_running_skips_setup(self, setup, running):
        self.assertEqual(launcher.main(), 0)
        setup.assert_not_called()

    @patch('start_review.running', return_value=False)
    @patch('start_review.configure')
    @patch('start_review.ensure_media', side_effect=SystemExit('ffmpeg, ffprobe'))
    def test_missing_media_tools(self, media, configure, running):
        with self.assertRaisesRegex(SystemExit, 'ffmpeg, ffprobe'):
            launcher.main()
        configure.assert_called_once()

    @patch('start_review.subprocess.run')
    def test_missing_dependency_installs_locally_and_rechecks(self, run):
        run.return_value.returncode = 1
        launcher.dependencies()
        check, install, recheck = run.call_args_list
        self.assertEqual(check.args, recheck.args)
        self.assertIn(str(launcher.ROOT / '.spike' / 'review-lib'), install.args[0])
        self.assertTrue(recheck.kwargs['check'])
