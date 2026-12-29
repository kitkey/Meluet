"""Stdlib-only isolated API checks. Never connects to a fixed/live port."""
import copy
import json
import os
import sys
import threading
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_sharing import SharingTests
from server import Store


class PrivateIdeasTests(SharingTests):
    # Inherit the established isolated loopback fixture, not its tests.
    test_scoped_roles_revocation_and_mcp = None
    test_presentation_presence_is_role_checked = None

    def setUp(self):
        super().setUp()
        self.owner = self.call('/api/sharing', {'action': 'enable'})[1]['credential']
        self.link = self.call('/api/sharing', {'action': 'invite', 'role': 'editor'}, self.owner)[1]
        self.a = self.join(self.link['token'])
        self.b = self.join(self.link['token'])
        self.o = self.join(self.owner)

    def join(self, parent):
        status, data, _ = self.call('/api/ideas', {'action': 'join'}, parent)
        self.assertEqual(status, 200, data)
        return parent, data['participantCredential']

    def ideas(self, credentials, payload=None):
        parent, child = credentials
        return self.call('/api/ideas', payload, parent, {'X-Meluet-Participant': child})

    def post(self, credentials, action, **kw):
        return self.ideas(credentials, dict(action=action, opId=uuid.uuid4().hex, **kw))

    def start(self):
        value = self.ideas(self.o)[1]
        status, data, _ = self.post(self.o, 'start', revision=value['revision'])
        self.assertEqual(status, 200, data)
        return data

    def create(self, credentials, session, text):
        status, data, _ = self.post(credentials, 'create', sessionId=session, text=text)
        self.assertEqual(status, 200, data)
        return data['ideas'][-1]

    def test_isolation_retry_cas_restart_and_terminal(self):
        session = self.start()['sessionId']
        ia = self.create(self.a, session, 'ASCII_PRIVATE_A_291724')
        ib = self.create(self.b, session, 'ASCII_PRIVATE_B_927194')
        self.assertEqual(self.ideas(self.a)[1]['ideas'], [ia])
        self.assertEqual(self.ideas(self.b)[1]['ideas'], [ib])
        self.assertEqual(self.ideas(self.o)[1]['ideas'], [])
        self.assertEqual(self.post(self.b, 'update', sessionId=session, ideaId=ia['ideaId'], version=1, text='spoof')[0], 404)
        self.assertEqual(self.post(self.b, 'delete', sessionId=session, ideaId='unknown', version=1)[0], 404)
        self.assertEqual(self.ideas((self.owner, self.a[1]))[0], 403)
        for token in [self.owner, self.link['token']]:
            for path in ['/api/state', '/api/ideas']:
                value = json.dumps(self.call(path, token=token)[1])
                self.assertNotIn(ia['text'], value)
                self.assertNotIn(ib['text'], value)
        payload = dict(action='update', opId=uuid.uuid4().hex, sessionId=session, ideaId=ia['ideaId'], version=1, text='EDIT_A')
        self.assertEqual(self.ideas(self.a, payload)[0], 200)
        self.assertEqual(self.ideas(self.a, payload)[0], 200)
        self.assertEqual(self.ideas(self.a, dict(payload, text='different'))[0], 409)
        self.assertEqual(self.post(self.a, 'update', sessionId=session, ideaId=ia['ideaId'], version=1, text='stale')[0], 409)
        self.server.store = Store(self.server.store.path)
        self.assertEqual(self.ideas(self.a)[1]['ideas'][0]['text'], 'EDIT_A')
        phase = self.ideas(self.o)[1]
        reveal = dict(action='reveal', opId=uuid.uuid4().hex, sessionId=session, revision=phase['revision'])
        self.assertEqual(self.ideas(self.o, reveal)[0], 200)
        state = self.call('/api/state', token=self.owner)[1]['state']
        published = [o for o in state['objects'].values() if o.get('meetingSource') == 'private-collection:' + session]
        self.assertEqual({o['text'] for o in published}, {'EDIT_A', ib['text']})
        self.assertEqual(self.ideas(self.o, reveal)[0], 200)
        self.assertEqual(self.call('/api/state', token=self.owner)[1]['state'], state)
        self.assertEqual(self.post(self.a, 'create', sessionId=session, text='late')[0], 409)
        phase = self.start()
        self.create(self.a, phase['sessionId'], 'CANCEL_SENTINEL_719271')
        phase = self.ideas(self.o)[1]
        self.assertEqual(self.post(self.o, 'cancel', revision=phase['revision'], sessionId=phase['sessionId'])[0], 200)
        self.assertNotIn('CANCEL_SENTINEL_719271', json.dumps(self.server.store.get()))
        self.assertEqual(self.ideas(self.a)[1]['ideas'], [])

    def test_disk_failure_and_revoke(self):
        session = self.start()['sessionId']
        self.create(self.a, session, 'WRITE_FAILURE_DRAFT')
        before = copy.deepcopy(self.server.store.state)
        phase = self.ideas(self.o)[1]
        with patch('server.atomic_write', side_effect=OSError('synthetic failure')):
            self.assertEqual(self.post(self.o, 'reveal', sessionId=session, revision=phase['revision'])[0], 507)
        self.assertEqual(self.server.store.state, before)
        self.assertEqual(self.ideas(self.a)[1]['ideas'][0]['text'], 'WRITE_FAILURE_DRAFT')
        self.assertEqual(self.call('/api/sharing', {'action': 'revoke', 'id': self.link['id']}, self.owner)[0], 200)
        self.assertEqual(self.ideas(self.a)[0], 403)
        self.assertEqual(self.post(self.a, 'create', sessionId=session, text='revoked')[0], 403)

    def test_two_writers(self):
        session = self.start()['sessionId']
        idea = self.create(self.a, session, 'initial')
        barrier = threading.Barrier(3)
        results = []
        def update(text):
            barrier.wait()
            results.append(self.post(self.a, 'update', sessionId=session, ideaId=idea['ideaId'], version=1, text=text)[0])
        threads = [threading.Thread(target=update, args=(text,)) for text in ['first', 'second']]
        for thread in threads: thread.start()
        barrier.wait()
        for thread in threads: thread.join()
        self.assertEqual(sorted(results), [200, 409])

    def test_long_poll_rechecks_revoked_parent(self):
        revision = self.server.store.state['revision']
        entered = threading.Event()
        original = self.server.store.get
        result = []
        def tracked_get(since=None, wait=0):
            if since is not None: entered.set()
            return original(since, wait)
        with patch.object(self.server.store, 'get', side_effect=tracked_get):
            worker = threading.Thread(target=lambda: result.append(self.call(
                '/api/state?since=' + str(revision) + '&wait=0.25', token=self.link['token'])))
            worker.start()
            self.assertTrue(entered.wait(2))
            self.assertEqual(self.call('/api/sharing', {'action': 'revoke', 'id': self.link['id']}, self.owner)[0], 200)
            worker.join(3)
        self.assertFalse(worker.is_alive())
        self.assertEqual(result[0][0], 403)
        self.assertNotIn('state', result[0][1])


if __name__ == '__main__':
    if os.name == 'nt':
        import ctypes
        ctypes.windll.kernel32.SetProcessAffinityMask(ctypes.windll.kernel32.GetCurrentProcess(), 1)
    unittest.main()
