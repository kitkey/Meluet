"""Synthetic two-participant history tests; all storage stays beside this file."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from pathlib import Path
import http.client
import json
import sys
import tempfile
import threading
import unittest
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine
import server
from versions import Versions


def note(key, **extra):
    return dict(id=key, type='sticky', text='Synthetic', x=0, y=0, w=100, h=80, **extra)


class HistorySync(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'state.json'
        self.store = server.Store(self.path)
        self.op('fixture', 'replace', revision=self.store.state['revision'],
                board={'title': 'Synthetic history board', 'objects': {}})

    def op(self, actor='alice', kind='batch', **fields):
        return self.store.apply(dict(actor=actor, opId=uuid4().hex, type=kind, **fields))['state']

    def create(self, obj, actor='alice'):
        return self.op(actor, changes=[dict(action='create', object=obj)])

    def delete(self, key, actor='alice'):
        return self.op(actor, changes=[dict(action='delete', id=key,
            version=self.store.state['objects'][key]['version'])])

    def update(self, key, patch, actor='alice'):
        return self.op(actor, changes=[dict(action='update', id=key,
            version=self.store.state['objects'][key]['version'], patch=patch)])

    def recover(self):
        expected = deepcopy(self.store.state)
        self.path.write_bytes(b'{synthetic torn main')
        self.store = server.Store(self.path)
        self.assertTrue(self.store.recovered)
        self.assertEqual(self.store.state, expected)

    def reject(self, actor='alice', kind='undo'):
        before = deepcopy(self.store.state)
        with self.assertRaises(engine.OperationError) as error:
            self.op(actor, kind)
        self.assertEqual(error.exception.status, 409)
        self.assertEqual(self.store.state, before)

    def fixture(self, field):
        if field == 'layer':
            parent = dict(id='parent', type='layer', name='Synthetic layer', visible=True, locked=False)
        elif field == 'frame':
            parent = dict(id='parent', type='shape', shape='frame', text='Synthetic frame', x=0, y=0, w=600, h=400)
        elif field == 'mindParent':
            parent = note('parent', mindParent='')
        else:
            parent = note('parent')
        child = (dict(id='child', type='shape', shape='comment', text='', x=10, y=10, w=32, h=32,
                      thread=[], resolved=False, anchor='parent') if field == 'anchor'
                 else note('child', **{field: 'parent'}))
        self.create(parent, 'seed')
        self.create(child)
        return parent, child

    def test_restore_cannot_attach_to_foreign_recreated_reference(self):
        for field in ('anchor', 'layer', 'frame', 'mindParent'):
            with self.subTest(field=field):
                self.setUp()
                parent, _ = self.fixture(field)
                self.delete('child')
                self.delete('parent', 'bob')
                self.create(parent, 'bob')
                self.reject()
                self.recover()
                self.reject()

    def test_reference_move_and_own_restore_chain_remain_undoable(self):
        for field in ('anchor', 'frame', 'mindParent', 'layer'):
            with self.subTest(field=field):
                self.setUp()
                self.fixture(field)
                self.delete('child')
                self.update('parent', {'name': 'Renamed'} if field == 'layer' else {'x': 200}, 'bob')
                self.recover()
                self.op(kind='undo')
                self.assertEqual(self.store.state['objects']['child'][field], 'parent')
                self.delete('child')
                self.delete('parent')
                self.op(kind='undo')
                self.op(kind='undo')
                self.assertEqual(self.store.state['objects']['child'][field], 'parent')

    def test_redo_cannot_attach_to_foreign_recreated_reference(self):
        self.fixture('anchor')
        self.op(kind='undo')
        self.delete('parent', 'bob')
        self.create(note('parent'), 'bob')
        self.recover()
        self.reject(kind='redo')

    def test_undo_creation_with_new_foreign_comment_is_conflict(self):
        self.create(note('parent'))
        self.create(dict(id='comment', type='shape', shape='comment', text='', x=10, y=10,
                         w=32, h=32, thread=[], resolved=False, anchor='parent'), 'bob')
        self.reject()

    def test_parallel_disjoint_edits_and_own_undo_survive_recovery(self):
        self.create(note('one'), 'seed')
        self.create(note('two'), 'seed')
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda p: self.update(*p), [('one', {'x': 50}, 'alice'), ('two', {'x': 75}, 'bob')]))
        self.recover()
        self.op(kind='undo')
        self.assertEqual(self.store.state['objects']['one']['x'], 0)
        self.assertEqual(self.store.state['objects']['two']['x'], 75)
        self.op('bob', 'undo')
        self.assertEqual(self.store.state['objects']['two']['x'], 0)

    def test_parallel_same_object_has_one_winner_and_one_conflict(self):
        self.create(note('one'), 'seed')
        version = self.store.state['objects']['one']['version']
        def edit(actor):
            try:
                self.op(actor, changes=[dict(action='update', id='one', version=version, patch={'text': actor})])
                return 'ok'
            except engine.OperationError as error:
                return error.status
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(list(pool.map(edit, ['alice', 'bob'])), ['ok', 409])

    def test_named_restore_creates_separate_board_without_private_history(self):
        self.create(note('one'))
        versions = Versions(server.BoardCatalog(self.store), server.atomic_write)
        saved = versions.execute('default', dict(action='save', actor='owner', opId='save',
            name='Synthetic checkpoint', revision=self.store.state['revision']))
        self.create(note('two'), 'bob')
        before = deepcopy(self.store.state)
        result = versions.execute('default', dict(action='restore', id=saved['id'], actor='owner', opId='restore'))
        self.assertEqual(self.store.state, before)
        self.assertEqual(set(result['state']['objects']), {'one'})
        restored = versions.catalog.get(result['id'])
        self.assertFalse(restored.state['_history'])
        self.assertFalse(restored.state.get('_redo'))

    def test_foreign_undo_restores_original_reference_identity(self):
        self.fixture('anchor')
        self.delete('child')
        self.delete('parent', 'bob')
        self.op('bob', 'undo')
        self.recover()
        self.op(kind='undo')
        self.assertEqual(self.store.state['objects']['child']['anchor'], 'parent')

    def test_reference_conflict_rejects_entire_mixed_undo_transaction(self):
        self.create(note('parent'), 'seed')
        self.create(dict(id='child', type='shape', shape='comment', text='', x=10, y=10,
                         w=32, h=32, thread=[], resolved=False, anchor='parent'), 'seed')
        self.create(note('own'))
        self.op(changes=[dict(action='delete', id='child', version=self.store.state['objects']['child']['version']),
                         dict(action='update', id='own', version=self.store.state['objects']['own']['version'],
                              patch={'x': 200})])
        self.delete('parent', 'bob')
        self.create(note('parent'), 'bob')
        self.reject()
        self.assertEqual(self.store.state['objects']['own']['x'], 200)

    def test_legacy_committed_undo_journal_recovers_but_new_undo_stays_guarded(self):
        journal = Path(__file__).with_name('fixtures') / 'legacy_reference_undo.json'
        self.store.backup.write_bytes(journal.read_bytes())
        self.path.write_bytes(b'{synthetic torn main')
        self.store = server.Store(self.path)
        self.assertTrue(self.store.recovered)
        self.assertEqual(self.store.state['objects']['child']['anchor'], 'parent')
        self.delete('child')
        self.delete('parent', 'bob')
        self.create(note('parent'), 'bob')
        self.reject()

    def test_legacy_replay_still_requires_exact_committed_result(self):
        journal = json.loads((Path(__file__).with_name('fixtures') / 'legacy_reference_undo.json').read_text('utf8'))
        journal['redo']['result'] = '0' * 64
        journal.pop('sha256')
        journal['sha256'] = server.digest(journal)
        self.store.backup.write_bytes(server.encode(journal))
        self.path.write_bytes(b'{synthetic torn main')
        with self.assertRaises(RuntimeError):
            server.Store(self.path)


class HTTPParticipants(unittest.TestCase):
    def test_two_http_participants_same_revision_then_private_undo_after_recovery(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as tmp:
            path = Path(tmp) / 'state.json'
            store = server.Store(path)
            store.apply(dict(actor='fixture', opId='empty', type='replace', revision=store.state['revision'],
                             board={'title': 'Synthetic HTTP board', 'objects': {}}))
            service = server.Server(0, store)
            thread = threading.Thread(target=service.serve_forever, kwargs={'poll_interval': .01}, daemon=True)
            thread.start()
            def send(actor, kind='batch', **fields):
                client = http.client.HTTPConnection('127.0.0.1', service.server_port, timeout=5)
                try:
                    body = dict(actor=actor, opId=uuid4().hex, type=kind, **fields)
                    client.request('POST', '/api/op', server.encode(body),
                        {'Origin': service.origin, 'Content-Type': 'application/json'})
                    response = client.getresponse()
                    return response.status, json.loads(response.read())
                finally:
                    client.close()
            try:
                self.assertEqual(send('seed', changes=[dict(action='create', object=note('one'))])[0], 200)
                version = store.state['objects']['one']['version']
                with ThreadPoolExecutor(max_workers=2) as pool:
                    outcomes = list(pool.map(lambda actor: (actor, send(actor, changes=[dict(action='update',
                        id='one', version=version, patch={'text': actor})])[0]), ['alice', 'bob']))
                self.assertCountEqual([status for _, status in outcomes], [200, 409])
                winner = next(actor for actor, status in outcomes if status == 200)
                loser = next(actor for actor, status in outcomes if status == 409)
                self.assertEqual(send(loser, changes=[dict(action='create', object=note('foreign'))])[0], 200)
                path.write_bytes(b'{synthetic torn main')
                recovered = server.Store(path)
                self.assertTrue(recovered.recovered)
                service.store = recovered
                status, result = send(winner, 'undo')
                self.assertEqual(status, 200)
                self.assertEqual(result['state']['objects']['one']['text'], 'Synthetic')
                self.assertIn('foreign', result['state']['objects'])
            finally:
                service.shutdown()
                service.server_close()
                thread.join(timeout=3)
                self.assertFalse(thread.is_alive())


if __name__ == '__main__':
    unittest.main()
