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
        (self.root / '.env.example').write_text('FITCOACH_PROVIDER=bailian\nDEEPSEEK_API_KEY=\n')

    def test_first_and_second_run(self):
        def edit(*args, **kwargs):
            env = self.root / '.env'
            env.write_text(env.read_text(encoding='utf-8-sig').strip() + 'sk-example')
        with patch.object(review_setup, 'windows_editor', side_effect=edit) as editor:
            review_setup.configure(self.root)
            review_setup.configure(self.root)
            editor.assert_called_once()
        self.assertEqual(review_setup.settings(self.root), ('bailian', 'sk-example'))
        self.assertFalse((self.local / 'bailian.key').exists())

    def test_provider_pair(self):
        (self.root / '.env').write_text('FITCOACH_PROVIDER=deepseek\nDEEPSEEK_API_KEY="sk-official"')
        os.environ['DASHSCOPE_API_KEY'] = 'sk-cloud'
        self.assertEqual(review_setup.settings(self.root), ('deepseek', 'sk-official'))
        os.environ['FITCOACH_PROVIDER'] = 'bailian'
        with self.assertRaises(ValueError):
            review_setup.settings(self.root)
        os.environ['DEEPSEEK_API_KEY'] = 'sk-local'
        self.assertEqual(review_setup.settings(self.root), ('bailian', 'sk-local'))

    def test_environment_key_not_written(self):
        os.environ['DASHSCOPE_API_KEY'] = 'test'
        review_setup.configure(self.root)
        self.assertFalse((self.local / 'bailian.key').exists())
        self.assertTrue((self.local / 'bailian.workspace').exists())

    def test_keep_existing(self):
        self.local.mkdir()
        (self.local / 'bailian.workspace').write_text('ws-custom')
        (self.local / 'bailian.key').write_text('sk-existing')
        review_setup.configure(self.root)
        self.assertEqual((self.local / 'bailian.workspace').read_text(), 'ws-custom')
        self.assertEqual((self.local / 'bailian.key').read_text(), 'sk-existing')

    def test_keep_deepseek(self):
        os.environ['DEEPSEEK_API_KEY'] = 'test'
        review_setup.configure(self.root)
        self.assertFalse(self.local.exists())

    def test_invalid_input(self):
        with patch.object(review_setup, 'windows_editor'), self.assertRaises(SystemExit):
            review_setup.configure(self.root)
        self.assertFalse((self.local / 'bailian.key').exists())
