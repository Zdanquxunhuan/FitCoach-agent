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
                           summary='总评', highlights=[dict(title='亮点', evidence=[
                               dict(frameId=f, caption=f) for f in ['F002','F005']])],
                           issues=[self.issue(1)], question=None, limitation=None)

    def issue(self, index, priority=1):
        return dict(id=str(index), title=f'问题{index}', priority=priority,
                    description='看见什么', suggestion='怎么练', demoFocus='示范重点',
                    challenge=dict(title='目标', goal='下一次核对'),
                    evidence=[dict(frameId='F002', caption='转折')])

    def coach(self):
        return dict(self.answer, overallScore=100,
                    ratings=[dict(name=name, score=score, reason='依据', frameIds=['F002','F005'])
                             for name, score in zip(app.DIMENSIONS, [9,9,8,8,8,9])],
                    profile=dict(primary='<背部>'), tempo=dict(outName='下压', backName='回放'),
                    learning=dict(cue='慢慢放回', routine=[{}, dict(exercise='下压', sets='2', reps='12')]))

    def test_coaching_template(self):
        data = app.validate(self.coach(), self.frames)
        self.assertEqual(data['overallScore'], 85)
        self.assertEqual([r['actual'] for r in data['tempo']],
                         ['约 0.3 秒', '未单独计时', '约 0.3 秒', '约 0.7 秒'])
        self.assertEqual(len(data['learning']['routine']), 1)
        page = app.render(self.coach(), self.frames, 'test')
        for phrase in ('85 / 100', '&lt;背部&gt;', '动作节奏', '慢慢放回'):
            self.assertIn(phrase, page)

    def test_coaching_incomplete(self):
        for bad in [dict(score=True), dict(score=11), dict(frameIds=['F001','F999']),
                    dict(frameIds=['F001','F002']), dict(frameIds=['F005','F002'])]:
            answer = self.coach()
            answer['ratings'][-1].update(bad)
            data = app.validate(answer, self.frames)
            self.assertNotIn('overallScore', data)
            self.assertIsNone(data['ratings'][-1]['score'])
        data = app.validate(dict(self.coach(), count=1), self.frames)
        self.assertNotIn('overallScore', data)
        self.assertNotIn('tempo', data)

    def test_coaching_blocked(self):
        data = app.validate(self.coach(), self.frames, '其他动作')
        for field in ('ratings', 'overallScore', 'learning', 'tempo', 'profile'):
            self.assertNotIn(field, data)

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
            self.answer['highlights'][0]['evidence'][1]['frameId'] = fid
            data = app.validate(self.answer, self.frames)
            self.assertFalse(data['highlights'])
            self.assertEqual(len(data['issues']), 1)
            self.assertIsNone(data['summary'])

    def test_unknown_action(self):
        data = app.validate(dict(self.answer, action=None), self.frames)
        self.assertTrue(data['highlights'])
        self.assertFalse(data['issues'])

    def test_keep_all_valid_cards_in_priority_order(self):
        highlights = [dict(self.answer['highlights'][0], title=str(i)) for i in range(7)]
        issues = [self.issue(i, 3) for i in range(7)] + [self.issue(8), self.issue(9, 2)]
        data = app.validate(dict(self.answer, highlights=highlights, issues=issues), self.frames)
        self.assertEqual([h['title'] for h in data['highlights']], [str(i) for i in range(7)])
        self.assertEqual([item['id'] for item in data['issues']], ['8','9','0','1','2','3','4','5','6'])

    def test_focus_requires_valid_evidence_and_priority(self):
        answer = dict(self.answer, issues=[self.issue(1), self.issue(2), self.issue(3, 2),
                                           dict(self.issue(4), evidence=[])])
        for value, expected in [('2','2'), ('3','1'), ('4','1'), ('invalid','1')]:
            self.assertEqual(app.validate(dict(answer, focusId=value), self.frames)['focusId'], expected)
        self.assertNotIn('focusId', app.validate(dict(answer, focusId='2'), self.frames, '其他动作'))

    def test_drills_are_optional_and_evidence_backed(self):
        drills = [dict(id=f'd{i}', title=f'练习{i}', description='换向快', suggestion='慢放',
                       evidence=self.issue(1)['evidence']) for i in range(5)]
        answer = dict(self.answer, issues=[], drills=drills+[drills[0], {}, None,
                      dict(drills[0], id='invalid', title='缺图', evidence=[])])
        data = app.validate(answer, self.frames)
        self.assertNotIn('drills', data)
        self.assertEqual([item['priority'] for item in data['issues']], [3]*5)
        page = app.render(answer, self.frames, 'test')
        self.assertIn('可选练法', page)
        self.assertNotIn('示范重点', page)
        self.assertFalse(app.validate(answer, self.frames, '其他动作')['issues'])

    def test_keep_full_training_example(self):
        answer = self.coach()
        routine = [dict(exercise=str(i), sets='2', reps='10') for i in range(6)]
        answer['learning']['routine'] = routine
        self.assertEqual(app.validate(answer, self.frames)['learning']['routine'], routine)

    def test_missing_challenge_keeps_feedback(self):
        for challenge in (None, {}, {'goal': '缺标题'}):
            issue = self.issue(1)
            if challenge is None:
                del issue['challenge']
            else:
                issue['challenge'] = challenge
            answer = dict(self.answer, issues=[issue])
            data = app.validate(answer, self.frames)
            self.assertEqual(data['summary'], '总评')
            self.assertIsNone(data['issues'][0]['challenge'])
            page = app.render(answer, self.frames, 'test')
            self.assertIn('怎么练', page)
            self.assertNotIn('挑战目标', page)

    def test_isolate_bad_cards(self):
        bad = [None, self.issue(2, True), self.issue(3, 4), dict(self.issue(4), suggestion=''),
               dict(self.issue(5), evidence=[]), dict(self.issue(6), evidence=[
                   dict(frameId='F009', caption='超出')]), dict(self.issue(7), evidence=[
                   dict(frameId=f'F00{i}', caption='图') for i in range(1,5)])]
        issues = bad + [self.issue(1), self.issue(1), dict(self.issue(8), title='问题1')]
        data = app.validate(dict(self.answer, issues=issues), self.frames)
        self.assertEqual(data['issues'], [self.issue(1)])

    def test_default_open_and_escape(self):
        issue = self.issue(2, 2)
        issue['challenge']['title'] = '<script>'
        page = app.render(dict(self.answer, issues=[issue, self.issue(1)]), self.frames, 'test')
        self.assertEqual(page.count('<details open>'), 1)
        self.assertLess(page.index('问题1'), page.index('问题2'))
        self.assertNotIn('<script>', page)
        self.assertIn('&lt;script&gt;', page)

    def test_no_issue_no_challenge(self):
        page = app.render(dict(self.answer, issues=[]), self.frames, 'test')
        self.assertIn('<details open><summary>✓', page)
        self.assertNotIn('挑战', page)
        self.assertNotIn('可以优化的细节', page)

    def test_empty_is_not_a_passing_grade(self):
        page = app.render(dict(self.answer, issues=[], highlights=[]), self.frames, 'test')
        self.assertIn('没有可核对', page)
        self.assertNotIn('挑战', page)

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
            result = json.loads(report.with_name('result.json').read_text(encoding='utf-8'))
            self.assertEqual(result['record']['usage']['total_tokens'], 12)
            self.assertEqual(result['record']['promptVersion'], app.PROMPT_VERSION)
            self.assertEqual(result['record']['reasoningEffort'], json.loads(body).get('reasoning_effort'))

    def test_truncated_response_does_not_retry(self):
        with patch.dict(os.environ, DEEPSEEK_API_KEY='unit-test', DASHSCOPE_API_KEY='unit-test'), patch.object(app.request, 'build_opener') as opener:
            send = opener.return_value.open
            send.return_value = io.BytesIO(b'{"choices":[{"finish_reason":"length"}]}')
            with self.assertRaises(ValueError):
                app.analyze(app.payload(self.frames))
            send.assert_called_once()

    @patch.object(app, 'CONFIG', None)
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

    @patch.object(app, 'CONFIG', None)
    def test_bailian_credentials_are_separate(self):
        with patch.object(app, 'WORKSPACE', 'ws-test'), patch.dict(os.environ, DEEPSEEK_API_KEY='official', DASHSCOPE_API_KEY='cloud'):
            self.assertEqual(app.load_key(), 'cloud')
            body = json.loads(app.payload(self.frames))
            self.assertIs(body['enable_thinking'], True)
            self.assertNotIn('thinking', body)
            self.assertEqual(body['reasoning_effort'], 'low')

    def test_official_api_does_not_receive_bailian_parameters(self):
        with patch.object(app, 'WORKSPACE', None):
            body = json.loads(app.payload(self.frames))
            self.assertNotIn('enable_thinking', body)
            self.assertNotIn('reasoning_effort', body)
            self.assertEqual(body['thinking'], {'type': 'disabled'})

    def test_card_prompts_keep_schema(self):
        for compact in (False, True):
            body = json.loads(app.payload(self.frames, compact=compact))
            prompt = body['messages'][0]['content'][0]['text']
            self.assertEqual(prompt, app.COMPACT_PROMPT if compact else app.PROMPT)
            for key in (*self.answer, *self.issue(1), 'frameId', 'caption', 'goal'):
                self.assertIn(key, prompt)
            self.assertNotIn('坐姿划船', prompt)
            self.assertIn('不限条数', prompt)
            self.assertNotRegex(prompt, r'最多[三3]|0～3 项')

    def test_compact_is_opt_in_and_keeps_images(self):
        full = json.loads(app.payload(self.frames))
        short = json.loads(app.payload(self.frames, compact=True))
        self.assertEqual(full['messages'][0]['content'][0]['text'], app.PROMPT)
        self.assertLess(len(app.COMPACT_PROMPT), len(app.PROMPT))
        for body in (full, short):
            body['messages'][0]['content'].pop(0)
        self.assertEqual(full, short)

    def test_identification_precedes_coaching_without_hint(self):
        for compact in (False, True):
            content = json.loads(app.payload(self.frames, compact=compact))['messages'][0]['content']
            instructions = content[0]['text']
            self.assertLess(instructions.index(app.IDENTIFY), instructions.index(app.COACH))
            self.assertEqual(instructions.count(app.IDENTIFY), 1)
            self.assertNotIn('actionHint', instructions)
            self.assertEqual(len(content), 1 + 2 * len(self.frames))
            for frame, part in zip(self.frames, content[1::2]):
                self.assertEqual(part['text'], f'{frame} {self.frames[frame][0]:.3f}s')

    def test_blank_hint_preserves_automatic_request(self):
        for compact in (False, True):
            self.assertEqual(app.payload(self.frames, compact=compact),
                             app.payload(self.frames, compact=compact, action_hint='  '))
            parts = json.loads(app.payload(self.frames, compact=compact,
                                           action_hint='  动作"一  '))['messages'][0]['content']
            self.assertEqual(json.loads(parts[-1]['text']), {'actionHint': '动作"一'})
            self.assertIn('hintCheck', parts[0]['text'])
            self.assertEqual(len(parts), 2 * len(self.frames) + 2)

    def test_invalid_hint(self):
        for value in ('a' * 61, '多行\n文字'):
            with self.assertRaises(ValueError):
                app.payload(self.frames, action_hint=value)

    def test_hint_match_keeps_feedback(self):
        check = dict(status='match', reason='动作轨迹相符', frameIds=['F001','F002'])
        answer = dict(self.answer, hintCheck=check)
        page = app.render(answer, self.frames, 'test', action_hint='<别名>')
        self.assertIn('&lt;别名&gt;', page)
        self.assertIn('与画面相符', page)
        self.assertIn('问题1', page)
        self.assertNotIn('hintCheck', app.validate(answer, self.frames))

    def test_hint_mismatch_hides_unverified_alternative_and_challenge(self):
        check = dict(status='mismatch', reason='不同', frameIds=['F001','F003'])
        answer = dict(self.answer, hintCheck=check)
        data = app.validate(answer, self.frames, '其他动作')
        self.assertIsNone(data['action'])
        self.assertIsNone(data['basis'])
        self.assertIn('动作待确认', app.render(answer, self.frames, 'test', '其他动作'))
        self.assertEqual(data['hintCheck']['status'], 'mismatch')
        self.assertFalse(data['issues'])
        self.assertFalse(data['summary'])
        self.assertTrue(answer['issues'])

    def test_hint_check_fails_closed(self):
        valid = dict(status='match', reason='依据', frameIds=['F001','F003'])
        for check in (None, {}, dict(valid, status='unknown'), dict(valid, status='uncertain'),
                      dict(valid, status='mismatch'), dict(valid, frameIds=['F003','F001']),
                      dict(valid, frameIds=['F004','F099']), dict(valid, reason='')):
            data = app.validate(dict(self.answer, hintCheck=check), self.frames, '动作')
            self.assertEqual(data['hintCheck']['status'], 'uncertain')
            self.assertIsNone(data['action'])
            self.assertFalse(data['issues'])
            self.assertEqual(data['count'], 2)
