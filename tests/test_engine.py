"""Engine regression tests: transactional safety, history and malformed inputs."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e


def sticky(key):
    return dict(id=key, type='sticky', x=0, y=0, w=200, h=140, text=key, color='yellow')


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.state = dict(revision=1, title='Тест', objects={},
                          voting=dict(phase='idle', limit=3, round=0, votes={}),
                          timer=e.fresh_timer(), _history={}, _seen={})
        self.sequence = 0

    def test_import_revision_guards_preview_and_source_survives_undo(self):
        self.create('foreign','b')
        self.rejects(type='batch',revision=1,changes=[dict(action='create',object=sticky('new'))])
        obj=sticky('new');obj['meetingSource']='{"id":"m_1","title":"Макет"}'
        self.op(type='batch',revision=self.state['revision'],changes=[dict(action='create',object=obj)])
        self.assertEqual(self.state['objects']['new']['meetingSource'],obj['meetingSource'])
        self.op(type='undo')
        self.assertNotIn('new',self.state['objects'])
        self.assertIn('foreign',self.state['objects'])

    def op(self, actor='a', **kwargs):
        self.sequence += 1
        self.state = e.apply_operation(self.state, dict(actor=actor, opId=str(self.sequence), **kwargs))
        return self.state

    def create(self, key, actor='a'):
        return self.op(actor, type='batch', changes=[dict(action='create', object=sticky(key))])

    def update(self, key, x, actor='a'):
        return self.op(actor, type='batch', changes=[dict(action='update', id=key,
                       version=self.state['objects'][key]['version'], patch=dict(x=x))])

    def delete(self, key, actor='a'):
        return self.op(actor, type='batch', changes=[dict(action='delete', id=key,
                       version=self.state['objects'][key]['version'])])

    def rejects(self, **kwargs):
        original = copy.deepcopy(self.state)
        with self.assertRaises(e.OperationError):
            self.op(**kwargs)
        self.assertEqual(self.state, original)

    def closed_votes(self):
        self.create('x')
        self.op(type='startVote', round=0, limit=3)
        self.op('b', type='vote', round=1, id='x')
        self.op(type='endVote', round=1)

    def test_interleaved_objects_three_undo(self):
        self.create('x', 'seed'); self.create('y', 'seed')
        self.update('x', 10); self.update('y', 20); self.update('x', 30)
        self.op(type='undo'); self.op(type='undo'); self.op(type='undo')
        self.assertEqual(self.state['objects']['x']['x'], 0)
        self.assertEqual(self.state['objects']['y']['x'], 0)

    def test_never_cross_foreign_edit_even_same_content(self):
        self.create('x', 'seed')
        self.update('x', 10); self.update('x', 10, 'b'); self.update('x', 30)
        self.op(type='undo')
        self.rejects(type='undo')
        self.assertEqual(self.state['objects']['x']['x'], 10)

    def test_deleted_aba_rejects_undo(self):
        self.create('x', 'seed'); self.delete('x')
        self.create('x', 'b'); self.delete('x', 'b')
        self.rejects(type='undo')

    def test_restore_closed_votes_same_round(self):
        self.closed_votes(); self.delete('x')
        self.assertEqual(self.state['voting']['votes']['b'], [])
        self.op(type='undo')
        self.assertEqual(self.state['voting']['votes']['b'], ['x'])

    def test_do_not_restore_votes_into_new_round(self):
        self.closed_votes(); self.delete('x')
        self.op(type='startVote', round=1, limit=1)
        self.op(type='undo')
        self.assertEqual(self.state['voting']['votes'], {})

    def test_open_vote_cannot_restart_or_delete_voted(self):
        self.create('x'); self.op(type='startVote', round=0, limit=1)
        self.op('b', type='vote', round=1, id='x')
        self.rejects(type='startVote', round=1, limit=3)
        original = copy.deepcopy(self.state)
        with self.assertRaises(e.OperationError): self.delete('x')
        self.assertEqual(original, self.state)

    def test_atomic_batch(self):
        self.create('x')
        self.rejects(type='batch', changes=[dict(action='update', id='x', version=self.state['objects']['x']['version'], patch=dict(x=100)), dict(action='delete', id='absent', version=1)])

    def test_cascade_undo_and_new_dependency_guard(self):
        self.create('x'); self.create('y')
        self.op(type='batch', changes=[dict(action='create', object=dict(id='edge', type='edge', **{'from': 'x', 'to': 'y'}))])
        self.delete('x'); self.assertNotIn('edge', self.state['objects'])
        self.op(type='undo'); self.assertIn('edge', self.state['objects'])
        self.create('z')
        self.op('b', type='batch', changes=[dict(action='create', object=dict(id='newedge', type='edge', **{'from': 'z', 'to': 'y'}))])
        self.rejects(type='undo')

    def test_dedup_and_version_monotonic_replace(self):
        operation = dict(actor='a', opId='receipt', type='batch', changes=[dict(action='create', object=sticky('x'))])
        self.state = e.apply_operation(self.state, operation)
        self.assertEqual(e.apply_operation(self.state, operation), self.state)
        with self.assertRaises(e.OperationError): e.apply_operation(self.state, dict(operation, type='undo'))
        old = self.state['objects']['x']['version']
        self.op(type='replace', revision=self.state['revision'], board=dict(title='Новая', objects={'x': sticky('x')}))
        self.assertGreater(self.state['objects']['x']['version'], old)
        self.rejects(type='batch', changes=[dict(action='update', id='x', version=old, patch=dict(x=1))])

    def test_malformed_commands_never_crash_or_mutate(self):
        cases = [None, [], {}, dict(type=[]), dict(type='batch', changes=[None]),
                 dict(type='batch', changes=[dict(action='create', object=dict(sticky('x'), color=[]))]),
                 dict(type='batch', changes=[dict(action='create', object=dict(sticky('x'), x=10**1000))]),
                 dict(type='batch', changes=[dict(action='create', object=dict(id='edge', type='edge', **{'from': [], 'to': {}}))]),
                 dict(type='replace', revision=1, board=dict(title='Bad', objects={'a': dict(id='a', type='edge', version=1, **{'from': 'b', 'to': 'c'}), 'b': 'bad'}))]
        for case in cases:
            with self.subTest(case=str(case)[:100]):
                original = copy.deepcopy(self.state)
                operation = dict(actor='a', opId='bad', **case) if isinstance(case, dict) else case
                with self.assertRaises(e.OperationError): e.apply_operation(self.state, operation)
                self.assertEqual(self.state, original)

    def test_corrupted_history_rejected_before_use(self):
        self.create('x')
        base = copy.deepcopy(self.state)
        corruptions = [[], {'a': {}}, {'a': [None]}, {'a': [dict(before={}, after=[])]},
                       {'a': [dict(before={'x': None}, after={})]},
                       {'a': [dict(before={'x': None}, after={'x': dict(sticky('x'), version='oops')})]},
                       {'a': [dict(before={'x': None}, after={'x': None}, deleted={'x': []})]}]
        for history in corruptions:
            with self.subTest(history=history):
                state = copy.deepcopy(base); state['_history'] = history
                with self.assertRaises(e.OperationError): e.validate_state(state)
                with self.assertRaises(e.OperationError): e.apply_operation(state, dict(actor='a', opId='undo', type='undo'))

    def test_table_limits(self):
        valid = dict(sticky('t'), type='table', text=json.dumps([['a', 'b'], ['c']]))
        self.op(type='batch', changes=[dict(action='create', object=valid)])
        self.rejects(type='batch', changes=[dict(action='create', object=dict(valid, id='bad', text=json.dumps([['x' * 501]])))])


if __name__ == '__main__':
    unittest.main()
