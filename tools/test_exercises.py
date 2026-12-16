"""Offline V8 catalog, hint gating and upload contract tests."""
from io import BytesIO
import json
import unittest
from unittest.mock import patch

import exercise_catalog as catalog
import fitcoach_vlm as vlm
import review_api as api


class ExerciseTest(unittest.TestCase):
    frames = {'F001': (0., b'a'), 'F002': (1., b'b'), 'F003': (2., b'c')}
    hint = '反向飞鸟'

    def result(self, status, action='绳索反向飞鸟'):
        return dict(action=action, basis='双臂展开', summary='总评', question=None, limitation=None,
                    count=1, reps=[list(self.frames)], partial=[], highlights=[], issues=[],
                    learning=dict(cue='向两侧打开'), hintCheck=dict(status=status,
                    reason='展开时屈肘幅度较大', frameIds=['F001','F002']))

    def test_catalog_matches_picker(self):
        self.assertEqual(len(catalog.CATALOG), 16)
        self.assertEqual(len({row['code'] for row in catalog.CATALOG}), 16)
        self.assertEqual(len(catalog.INDEX), sum(1+len(x['aliases']) for x in catalog.CATALOG))
        js = catalog.HERE.parent / 'miniapp/utils/exercises.js'
        self.assertEqual(catalog.picker_source(), js.read_text(encoding='utf-8'))

    def test_exact_or_alias_only(self):
        for row in catalog.CATALOG:
            for value in [row['name'], *row['aliases']]:
                self.assertIs(catalog.lookup(value), row)
        for value in ('下压', '划船', '高位下拉和弯举', '练背'):
            self.assertIsNone(catalog.lookup(value))

    def test_single_profile_injection(self):
        for compact in (True, False):
            for hint in ('绳索后束飞鸟', '自定义动作', ''):
                body = json.loads(vlm.payload(self.frames, compact=compact, action_hint=hint))
                parts = body['messages'][0]['content']
                prompt = parts[0]['text']
                self.assertEqual('目标动作参考' in prompt, hint == '绳索后束飞鸟')
                self.assertNotIn(catalog.lookup('高位下拉')['movement'], prompt)
                self.assertEqual('technique_deviation' in prompt, bool(hint))
                if hint:
                    self.assertEqual(json.loads(parts[-1]['text']), dict(actionHint=hint))

    def test_deviation_is_reportable(self):
        result = self.result('TECHNIQUE_DEVIATION')
        d = vlm.validate(result, self.frames, self.hint)
        self.assertEqual(d['hintCheck']['status'], 'technique_deviation')
        self.assertEqual(d['learning']['cue'], '向两侧打开')
        self.assertIn('有细节可调整', vlm.render(result, self.frames, 'test', self.hint))

    def test_invalid_evidence_or_contradiction_blocks(self):
        bad = self.result('technique_deviation')
        bad['hintCheck']['frameIds'] = ['F002', 'F001']
        for raw in (bad, self.result('mismatch'), self.result('match','杠铃弯举'),
                    self.result('technique_deviation','面拉')):
            d = vlm.validate(raw, self.frames, self.hint)
            self.assertEqual(d['hintCheck']['status'], 'uncertain')
            self.assertNotIn('learning', d)
            self.assertIsNone(d['action'])

    def test_mismatch_requires_direct_conflict_for_catalog_target(self):
        answer = self.result('mismatch', '划船')
        data = vlm.validate(answer, self.frames, self.hint)
        self.assertEqual(data['hintCheck']['status'], 'uncertain')
        self.assertEqual(data['hintCheck']['frameIds'], ['F001','F002'])

    def test_upload_once_per_path(self):
        for status in ('match', 'technique_deviation', 'mismatch', 'uncertain', None):
            action = '坐姿划船' if status == 'mismatch' else '绳索反向飞鸟'
            raw = self.result(status, action)
            if status == 'mismatch':
                raw['hintCheck']['conflictEvidence'] = '坐姿屈肘拉向腹部'
            with patch.object(api, 'check_duration'), patch.object(vlm, 'sample', return_value=self.frames), \
                    patch.object(vlm, 'analyze', return_value=(raw, 'test', {})) as call:
                reply = api.review(api.UploadFile(file=BytesIO(b'video')), self.hint if status else '', 'confirm')
                call.assert_called_once()
            d = reply['report']
            self.assertEqual(d['count'], 1)
            if status:
                self.assertEqual(d['hintCheck']['status'], status)
                self.assertTrue(d['hintCheck']['reason'])
            else:
                self.assertNotIn('hintCheck', d)
            self.assertEqual('learning' in d, status not in ('mismatch', 'uncertain'))
