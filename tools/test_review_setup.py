import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import review_setup


class SetupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.local = self.root / '.spike'
        (self.root / 'config').mkdir()
        (self.root / 'config/bailian.workspace').write_text('ws-default')
        env = patch.dict(os.environ, {}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        prompt = patch.object(review_setup, 'ask_key', return_value='sk-test')
        self.ask = prompt.start()
        self.addCleanup(prompt.stop)

    def test_first_and_second_run(self):
        review_setup.configure(self.root)
        review_setup.configure(self.root)
        self.ask.assert_called_once()
        self.assertEqual((self.local / 'bailian.key').read_text(), 'sk-test')
        self.assertEqual((self.local / 'bailian.workspace').read_text(), 'ws-default')

    def test_environment_key_not_written(self):
        os.environ['DASHSCOPE_API_KEY'] = 'test'
        review_setup.configure(self.root)
        self.ask.assert_not_called()
        self.assertFalse((self.local / 'bailian.key').exists())
        self.assertTrue((self.local / 'bailian.workspace').exists())

    def test_keep_existing(self):
        self.local.mkdir()
        (self.local / 'bailian.workspace').write_text('ws-custom')
        (self.local / 'bailian.key').write_text('sk-existing')
        review_setup.configure(self.root)
        self.ask.assert_not_called()
        self.assertEqual((self.local / 'bailian.workspace').read_text(), 'ws-custom')
        self.assertEqual((self.local / 'bailian.key').read_text(), 'sk-existing')

    def test_keep_deepseek(self):
        os.environ['DEEPSEEK_API_KEY'] = 'test'
        review_setup.configure(self.root)
        self.ask.assert_not_called()
        self.assertFalse(self.local.exists())

    def test_invalid_input(self):
        self.ask.return_value = ''
        with self.assertRaises(SystemExit):
            review_setup.configure(self.root)
        self.assertFalse((self.local / 'bailian.key').exists())
