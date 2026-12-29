"""Synthetic storage faults and real localhost retries; never opens project data/."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import http.client
import json
from pathlib import Path
import socket
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine
import server


def command(actor, kind, **fields):
    return dict(actor=actor, opId=uuid4().hex, type=kind, **fields)


def note(key, **fields):
    return dict(id=key, type='sticky', x=10, y=20, w=180, h=120,
                text='Synthetic note', color='yellow', **fields)


def create(actor, key):
    return command(actor, 'batch', changes=[dict(action='create', object=note(key))])


def delete(actor, key, state):
    return command(actor, 'batch', changes=[dict(action='delete', id=key,
                   version=state['objects'][key]['version'])])


class StorageRecovery(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='resilience-', dir=ROOT / 'tests')
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / 'state.json'
        self.restart()
        self.apply(command('fixture', 'replace', revision=self.state()['revision'],
                           board=dict(title='Synthetic recovery board', objects={})))

    def restart(self):
        self.store = server.Store(self.path)

    def state(self):
        return self.store.get()['state']

    def apply(self, operation):
        return self.store.apply(operation)['state']

    def corrupt_main(self):
        self.path.write_bytes(b'{torn')
        self.restart()

    def reject(self, operation):
        expected = deepcopy(self.store.state)
        with self.assertRaises(engine.OperationError) as error:
            self.apply(operation)
        self.assertEqual(error.exception.status, 409)
        self.assertEqual(self.store.state, expected)

    def edge(self, actor='alice'):
        return command(actor, 'batch', changes=[dict(action='create', object={
            'id': 'link', 'type': 'edge', 'from': 'left', 'to': 'right'})])

    def seed_edge(self):
        self.apply(create('seed', 'left'))
        self.apply(create('seed', 'right'))
        return self.apply(self.edge())

    def test_latest_ack_and_private_history_survive_main_corruption(self):
        self.apply(create('alice', 'own'))
        operation = create('bob', 'foreign')
        expected = self.apply(operation)
        private = deepcopy(self.store.state)
        self.corrupt_main()
        self.assertEqual(self.state(), expected)
        self.assertEqual(self.store.state, private)
        with patch.object(server, 'atomic_write', wraps=server.atomic_write) as writes:
            self.assertEqual(self.apply(operation), expected)
            writes.assert_not_called()
        state = self.apply(command('alice', 'undo'))
        self.assertEqual(set(state['objects']), {'foreign'})

    def test_parallel_duplicate_receipt_commits_once_and_recovers(self):
        operation = create('alice', 'once')
        revision = self.state()['revision']
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(self.apply, [deepcopy(operation) for _ in range(8)]))
        self.assertTrue(all(result == results[0] for result in results))
        self.assertEqual(self.state()['revision'], revision + 1)
        self.corrupt_main()
        self.assertEqual(self.state(), results[0])
        self.reject(dict(operation, type='undo'))

    def test_precommit_failure_keeps_files_state_and_receipt_unchanged(self):
        before = deepcopy(self.store.state)
        saved = self.path.read_bytes(), self.store.backup.read_bytes()
        operation = create('alice', 'not_committed')
        real = server.atomic_write

        def fail_journal(path, data):
            if path == self.store.backup:
                raise OSError('Synthetic journal failure')
            return real(path, data)

        with patch.object(server, 'atomic_write', side_effect=fail_journal):
            with self.assertRaises(OSError):
                self.apply(operation)
        self.assertEqual(self.store.state, before)
        self.assertEqual((self.path.read_bytes(), self.store.backup.read_bytes()), saved)
        self.restart()
        self.assertEqual(self.store.state, before)
        self.assertIn('not_committed', self.apply(operation)['objects'])

    def test_pending_commit_recovers_and_same_retry_does_not_repeat(self):
        operation = create('alice', 'pending')
        real = server.atomic_write

        def fail_main(path, data):
            if path == self.path:
                raise OSError('Synthetic main publication failure')
            return real(path, data)

        with patch.object(server, 'atomic_write', side_effect=fail_main):
            with self.assertRaises(server.PendingWrite):
                self.apply(operation)
            committed = deepcopy(self.store.state)
            self.restart()
            self.assertEqual(self.store.state, committed)
            with self.assertRaises(server.PendingWrite):
                self.apply(create('bob', 'must_wait'))
        self.assertEqual(self.apply(operation), engine.public_state(committed))
        self.assertEqual(self.store.state, committed)
        self.restart()
        self.assertEqual(self.store.state, committed)

    def test_valid_json_corruption_is_detected_and_other_copy_heals(self):
        expected = self.apply(create('alice', 'latest'))
        for path in (self.path, self.store.backup):
            with self.subTest(copy=path.name):
                envelope = json.loads(path.read_bytes())
                envelope['state']['title'] = 'Synthetic silent corruption'
                path.write_bytes(server.encode(envelope))
                self.restart()
                self.assertEqual(self.state(), expected)
                self.assertNotEqual(json.loads(path.read_bytes())['state']['title'],
                                    'Synthetic silent corruption')
        self.corrupt_main()
        self.assertEqual(self.state(), expected)

    def test_corrupt_both_copies_fails_closed_and_preserves_evidence(self):
        self.apply(create('alice', 'latest'))
        self.path.write_bytes(b'{first torn')
        self.store.backup.write_bytes(b'{second torn')
        saved = self.path.read_bytes(), self.store.backup.read_bytes()
        with self.assertRaises(RuntimeError):
            self.restart()
        self.assertEqual((self.path.read_bytes(), self.store.backup.read_bytes()), saved)

    def test_short_write_never_publishes_partial_command(self):
        expected = self.state()
        original = server.os.fdopen

        def short_write(*args, **kwargs):
            stream = original(*args, **kwargs)
            write = stream.write
            stream.write = lambda data: write(data[:-1])
            return stream

        with patch.object(server.os, 'fdopen', side_effect=short_write):
            with self.assertRaisesRegex(OSError, 'Incomplete board write'):
                self.apply(create('alice', 'partial'))
        self.restart()
        self.assertEqual(self.state(), expected)

    def test_rename_error_after_publication_keeps_live_and_restart_consistent(self):
        original = server.os.replace

        def ambiguous(source, target):
            original(source, target)
            raise OSError('Synthetic ambiguous return after rename')

        with patch.object(server.os, 'replace', side_effect=ambiguous):
            expected = self.apply(create('alice', 'published'))
        self.restart()
        self.assertEqual(self.state(), expected)

    def test_old_snapshot_reads_without_writes_and_upgrades_on_edit(self):
        state = deepcopy(self.store.state)
        legacy = server.encode(dict(state=state))
        self.path.write_bytes(legacy)
        self.store.backup.unlink()
        self.restart()
        self.assertEqual(self.store.state, state)
        self.assertEqual(self.path.read_bytes(), legacy)
        self.assertFalse(self.store.backup.exists())
        expected = self.apply(create('alice', 'upgrade'))
        self.assertEqual(json.loads(self.path.read_bytes())['format'], 'board-2')
        self.corrupt_main()
        self.assertEqual(self.state(), expected)

    def test_undo_cannot_rebase_over_foreign_delete_recreate_cycle(self):
        state = self.apply(create('alice', 'reused'))
        self.apply(delete('alice', 'reused', state))
        state = self.apply(create('bob', 'reused'))
        self.apply(delete('bob', 'reused', state))
        self.apply(create('alice', 'reused'))
        self.apply(command('alice', 'undo'))
        self.reject(command('alice', 'undo'))
        self.corrupt_main()
        self.reject(command('alice', 'undo'))

    def test_undo_link_rejects_recreated_foreign_endpoint(self):
        state = self.seed_edge()
        state = self.apply(delete('alice', 'link', state))
        self.apply(delete('bob', 'left', state))
        self.apply(create('bob', 'left'))
        self.reject(command('alice', 'undo'))
        self.corrupt_main()
        self.reject(command('alice', 'undo'))
        self.assertNotIn('link', self.state()['objects'])

    def test_undo_link_allows_endpoint_move_and_own_restoration_chain(self):
        state = self.seed_edge()
        state = self.apply(delete('alice', 'link', state))
        state = self.apply(command('bob', 'batch', changes=[dict(action='update', id='left',
            version=state['objects']['left']['version'], patch=dict(x=190))]))
        state = self.apply(command('alice', 'undo'))
        self.assertEqual(state['objects']['left']['x'], 190)
        state = self.apply(delete('alice', 'link', state))
        self.apply(delete('alice', 'left', state))
        self.corrupt_main()
        self.apply(command('alice', 'undo'))
        state = self.apply(command('alice', 'undo'))
        self.assertEqual(state['objects']['link']['from'], 'left')


class LocalhostRecovery(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='resilience-http-', dir=ROOT / 'tests')
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / 'state.json'
        store = server.Store(self.path)
        store.apply(command('fixture', 'replace', revision=store.state['revision'],
                            board=dict(title='Synthetic network board', objects={})))
        self.service = server.Server(0, store)
        self.thread = threading.Thread(target=self.service.serve_forever,
                                       kwargs=dict(poll_interval=.01), daemon=True)
        self.addCleanup(self.stop)
        self.thread.start()

    def stop(self):
        self.service.shutdown()
        self.service.server_close()
        self.thread.join(timeout=3)
        self.assertFalse(self.thread.is_alive())

    def request(self, operation):
        connection = http.client.HTTPConnection('127.0.0.1', self.service.server_port, timeout=5)
        try:
            connection.request('POST', '/api/op', body=server.encode(operation), headers={
                'Origin': self.service.origin, 'Content-Type': 'application/json'})
            response = connection.getresponse()
            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def ok(self, operation):
        status, response = self.request(operation)
        self.assertEqual(status, 200, response)
        return response['state']

    def test_disconnected_task_import_retries_once_preserves_source_and_undo(self):
        source = json.dumps(dict(id='m_fixture', title='Synthetic task', owner='Test owner'),
                            ensure_ascii=False)
        item = note('meeting_fixture', meetingSource=source)
        operation = command('importer', 'batch', revision=self.service.store.state['revision'],
                            changes=[dict(action='create', object=item)])
        body = server.encode(operation)
        request = (f'POST /api/op HTTP/1.1\r\nHost: 127.0.0.1:{self.service.server_port}\r\n'
                   f'Origin: {self.service.origin}\r\nContent-Type: application/json\r\n'
                   f'Content-Length: {len(body)}\r\n\r\n').encode() + body
        with socket.create_connection(('127.0.0.1', self.service.server_port), timeout=3) as channel:
            channel.sendall(request)
        token = operation['actor'] + ':' + operation['opId']
        deadline = time.monotonic() + 5
        while token not in self.service.store.state.get('_seen', {}) and time.monotonic() < deadline:
            time.sleep(.02)
        self.assertIn(token, self.service.store.state['_seen'])
        committed = self.service.store.get()['state']
        self.assertEqual(self.ok(operation), committed)
        self.assertEqual(committed['objects']['meeting_fixture']['meetingSource'], source)
        other = self.ok(create('bob', 'foreign'))
        state = self.ok(command('importer', 'undo'))
        self.assertEqual(set(state['objects']), {'foreign'})
        self.assertEqual(state['objects']['foreign'], other['objects']['foreign'])
        # A new import after undo uses a fresh receipt, as the browser does.
        operation = command('importer', 'batch', revision=state['revision'],
                            changes=[dict(action='create', object=item)])
        state = self.ok(operation)
        self.assertEqual(set(state['objects']), {'foreign', 'meeting_fixture'})
        self.assertEqual(self.ok(operation), state)

    def test_http_503_after_commit_requires_same_receipt_then_returns_200(self):
        operation = create('alice', 'pending_http')
        real = server.atomic_write

        def fail_main(path, data):
            if path == self.path:
                raise OSError('Synthetic disk failure')
            return real(path, data)

        with patch.object(server, 'atomic_write', side_effect=fail_main):
            status, response = self.request(operation)
            self.assertEqual((status, response['code']), (503, 'pending'))
            committed = response['state']
            self.assertIn('pending_http', committed['objects'])
            status, response = self.request(create('bob', 'blocked'))
            self.assertEqual((status, response['code']), (503, 'pending'))
            self.assertEqual(response['state'], committed)
        self.service.store = server.Store(self.path)
        self.assertEqual(self.ok(operation), committed)
        self.assertEqual(self.ok(operation), committed)
        status, response = self.request(dict(operation, type='undo'))
        self.assertEqual(status, 409, response)

    def test_http_507_before_commit_has_no_effect_and_can_retry(self):
        before = self.service.store.get()['state']
        operation = create('alice', 'storage_http')
        with patch.object(server, 'atomic_write', side_effect=OSError('Synthetic unavailable disk')):
            status, response = self.request(operation)
        self.assertEqual((status, response['code']), (507, 'storage'))
        self.assertEqual(response['state'], before)
        self.service.store = server.Store(self.path)
        self.assertEqual(self.service.store.get()['state'], before)
        state = self.ok(operation)
        self.assertEqual(state['revision'], before['revision'] + 1)

    def test_http_timer_and_vote_recovery_preserve_deadline_and_single_toggle(self):
        timer = command('host', 'timer', action='start', seconds=45,
                        version=self.service.store.state['timer']['version'])
        with patch.object(engine.time, 'time', return_value=2_000_000):
            self.ok(timer)
        timer = command('host', 'timer', action='pause',
                        version=self.service.store.state['timer']['version'])
        with patch.object(engine.time, 'time', return_value=2_000_012.75):
            paused = self.ok(timer)
        self.assertAlmostEqual(paused['timer']['remaining'], 32.25)
        self.path.write_bytes(b'{torn')
        self.service.store = server.Store(self.path)
        with patch.object(engine.time, 'time', return_value=2_000_500):
            self.assertEqual(self.ok(timer), paused)
        self.ok(create('alice', 'choice'))
        opened = self.ok(command('host', 'startVote', limit=1,
                                 round=self.service.store.state['voting']['round']))
        vote = command('voter', 'vote', id='choice', round=opened['voting']['round'])
        voted = self.ok(vote)
        self.path.write_bytes(b'{torn')
        self.service.store = server.Store(self.path)
        self.assertEqual(self.ok(vote), voted)
        self.assertEqual(voted['voting']['votes']['voter'], ['choice'])
        closed = self.ok(command('host', 'endVote', round=voted['voting']['round']))
        self.assertEqual(closed['voting']['votes']['voter'], ['choice'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
