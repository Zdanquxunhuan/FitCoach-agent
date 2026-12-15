"""Offline tests. No credentials or video required."""
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import fitcoach_vlm as app


class ReportTest(unittest.TestCase):
    def setUp(self):
        self.frames = {f'F{i:03}': (i / 3, bytes([i])) for i in range(1, 7)}
        self.answer = dict(action='动作', basis='依据', count=2, partial=[],
                           reps=[['F001','F002','F003'], ['F004','F005','F006']],
                           observation='观察', inference='推断', nextSet='建议',
                           evidence=[dict(frameId=f, caption=f) for f in ['F002','F005']],
                           question=None, limitation=None)

    def test_count_conflict_keeps_local_reps(self):
        data = app.validate(dict(self.answer, count=8), self.frames)
        self.assertIsNone(data['count'])
        self.assertEqual(len(data['reps']), 2)

    def test_invalid_cycles(self):
        for ids in [['F001','F003','F002'], ['F003','F004','F009'], ['F001','F001','F002']]:
            data = app.validate(dict(self.answer, reps=[ids], count=1), self.frames)
            self.assertIsNone(data['count'])
            self.assertFalse(data['reps'])

    def test_missing_or_reversed_evidence(self):
        for fid in ('F001', 'F007'):
            self.answer['evidence'][1]['frameId'] = fid
            data = app.validate(self.answer, self.frames)
            for key in ('observation', 'inference', 'nextSet', 'evidence'):
                self.assertFalse(data[key])

    def test_unknown_action(self):
        data = app.validate(dict(self.answer, action=None), self.frames)
        self.assertTrue(data['observation'])
        self.assertIsNone(data['nextSet'])

    def test_escape(self):
        page = app.render(dict(self.answer, action='<script>'), self.frames, 'test')
        self.assertNotIn('<script>', page)
        self.assertIn('&lt;script&gt;', page)

    def test_no_send_by_default(self):
        with patch('sys.argv', ['app','private.mp4']), patch.object(app, 'sample', return_value=self.frames), \
                patch.object(app, 'analyze') as api:
            app.main()
            api.assert_not_called()

    def test_one_request_and_report(self):
        response = dict(model='test', usage={'total_tokens':12}, choices=[
            dict(finish_reason='stop', message=dict(content=json.dumps(self.answer)))])
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, DEEPSEEK_API_KEY='unit-test', DASHSCOPE_API_KEY='unit-test'), \
                patch('sys.argv', ['app','private.mp4','--send','--out',folder]), \
                patch.object(app, 'sample', return_value=self.frames), patch.object(app.request, 'build_opener') as opener:
            send = opener.return_value.open
            send.return_value = io.BytesIO(json.dumps(response).encode())
            app.main()
            send.assert_called_once()
            body = send.call_args.args[0].data
            self.assertNotIn(b'private.mp4', body)
            content = json.loads(body)['messages'][0]['content']
            self.assertEqual([x['image_url']['url'] for x in content[2::2]],
                             [app.data_uri(raw) for _, raw in self.frames.values()])
            report, = Path(folder).glob('*/report.html')
            self.assertIn('AI 估计 · 2 次', report.read_text(encoding='utf-8'))
            self.assertIn('total_tokens', report.with_name('result.json').read_text(encoding='utf-8'))

    def test_truncated_response_does_not_retry(self):
        with patch.dict(os.environ, DEEPSEEK_API_KEY='unit-test', DASHSCOPE_API_KEY='unit-test'), patch.object(app.request, 'build_opener') as opener:
            send = opener.return_value.open
            send.return_value = io.BytesIO(b'{"choices":[{"finish_reason":"length"}]}')
            with self.assertRaises(ValueError):
                app.analyze(app.payload(self.frames))
            send.assert_called_once()

    def test_local_key_and_env_override(self):
        with patch.object(app, 'WORKSPACE', None), tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, DEEPSEEK_API_KEY=''), \
                patch.object(app, '__file__', str(Path(folder)/'tools'/'fitcoach_vlm.py')):
            private = Path(folder)/'.spike'
            private.mkdir()
            (private/'deepseek.key').write_text('test-local\n', encoding='utf-8-sig')
            self.assertEqual(app.load_key(), 'test-local')
            os.environ['DEEPSEEK_API_KEY'] = 'test-env'
            self.assertEqual(app.load_key(), 'test-env')

    def test_check_only(self):
        with patch('sys.argv', ['app', '--check-key']), patch.object(app, 'sample') as sample, \
                patch.object(app, 'call_api', return_value={'data': [{'id': 'test'}]}) as api:
            app.main()
            api.assert_called_once_with('models')
            sample.assert_not_called()

    def test_bailian_credentials_are_separate(self):
        with patch.object(app, 'WORKSPACE', 'ws-test'), patch.dict(os.environ, DEEPSEEK_API_KEY='official', DASHSCOPE_API_KEY='cloud'):
            self.assertEqual(app.load_key(), 'cloud')
            body = json.loads(app.payload(self.frames))
            self.assertIs(body['enable_thinking'], True)
            self.assertNotIn('thinking', body)
