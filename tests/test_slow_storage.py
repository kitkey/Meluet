"""Event-controlled fsync stalls; real files, fsync and localhost requests."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


def command(key):
    return {'actor': key, 'opId': 'receipt-' + key, 'type': 'batch', 'changes': [
        {'action': 'create', 'object': {'id': key, 'type': 'sticky', 'x': 0, 'y': 0,
          'w': 100, 'h': 80, 'text': 'Synthetic'}}]}


class FsyncGate:
    def __init__(self):
        self.entered = threading.Event()
        self.release = threading.Event()
        self.real = server.os.fsync
        self.calls = 0

    def __call__(self, fd):
        self.calls += 1
        if self.calls == 1:
            self.entered.set()
            if not self.release.wait(10):
                raise TimeoutError('Test did not release fsync gate')
        self.real(fd)


class SlowStorage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='slow-', dir=Path(__file__).parent)
        self.path = Path(self.tmp.name) / 'state.json'
        self.store = server.Store(self.path)
        self.store.apply({'actor': 'fixture', 'opId': 'empty', 'type': 'replace',
            'revision': self.store.state['revision'], 'board': {'title': 'Synthetic slow disk', 'objects': {}}})
        self.service = server.Server(0, self.store)
        self.thread = threading.Thread(target=self.service.serve_forever,
            kwargs={'poll_interval': .01}, daemon=True)
        self.thread.start()
        self.addCleanup(self.cleanup)

    def cleanup(self):
        self.store.get()  # Drain the fixture even when testing the original bug.
        self.service.shutdown()
        self.service.server_close()
        self.thread.join(3)
        self.assertFalse(self.thread.is_alive())
        self.tmp.cleanup()

    def send(self, body, timeout=2):
        client = http.client.HTTPConnection('127.0.0.1', self.service.server_port, timeout=timeout)
        try:
            client.request('POST', '/api/op', server.encode(body),
                {'Origin': self.service.origin, 'Content-Type': 'application/json'})
            response = client.getresponse()
            return response.status, json.loads(response.read())
        finally:
            client.close()

    def test_busy_queue_returns_retryable_status_without_committing_or_waiting_for_disk(self):
        gate = FsyncGate()
        first = command('first')
        initial = self.store.state['revision']
        with patch.object(server.os, 'fsync', side_effect=gate):
            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(self.send, first, .1)
                try:
                    self.assertTrue(gate.entered.wait(3))
                    with self.assertRaises(TimeoutError):
                        pending.result(2)
                    self.assertEqual(self.store.state['revision'], initial)
                    status, payload = self.send(command('second'), timeout=1)
                    self.assertEqual((status, payload['code']), (503, 'busy'))
                    self.assertNotIn('state', payload)
                    self.assertNotIn('second', self.store.state['objects'])
                finally:
                    gate.release.set()
            # The first client lost its response; the exact receipt commits once.
            self.store.get()  # Wait for the released real fsync to finish.
            status, state = self.send(first)
            self.assertEqual(status, 200)
            self.assertEqual(state['state']['revision'], initial + 1)
            self.assertEqual(gate.calls, 2)
            self.assertEqual(self.send(first)[1]['state'], state['state'])
            self.assertEqual(gate.calls, 2)
        recovered = server.Store(self.path)
        self.assertEqual(recovered.get()['state'], state['state'])

    def test_server_close_waits_until_fsync_stream_is_closed(self):
        gate = FsyncGate()
        closed = threading.Event()
        with patch.object(server.os, 'fsync', side_effect=gate):
            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(self.send, command('closing'), .1)
                closer = None
                try:
                    self.assertTrue(gate.entered.wait(3))
                    with self.assertRaises(TimeoutError):
                        pending.result(2)
                    self.service.shutdown()
                    closer = threading.Thread(target=lambda: (self.service.server_close(), closed.set()))
                    closer.start()
                    self.assertFalse(closed.wait(.2), 'server_close returned with a durable writer still open')
                finally:
                    gate.release.set()
                    # get waits for the real durable commit, also on the old server.
                    self.store.get()
                    if closer:
                        closer.join(3)
                self.assertTrue(closed.is_set())
            self.assertEqual(gate.calls, 2)
        self.assertIn('closing', server.Store(self.path).state['objects'])

    def test_eight_participants_retry_same_receipts_with_slow_real_fsync(self):
        real = server.os.fsync
        calls = []
        def delayed(fd):
            time.sleep(.035)
            calls.append(fd)
            real(fd)
        initial = self.store.state['revision']
        retries = []
        def submit(index):
            cmd = command('n' + str(index))
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                try:
                    status, value = self.send(cmd)
                except (TimeoutError, ConnectionError):
                    retries.append(index)
                    continue
                if status == 200:
                    return value
                self.assertEqual((status, value['code']), (503, 'busy'))
                retries.append(index)
                time.sleep(.01)
            self.fail('Retries did not finish within bounded deadline')
        with patch.object(server.os, 'fsync', side_effect=delayed):
            with ThreadPoolExecutor(max_workers=8) as pool:
                list(pool.map(submit, range(12)))
            state = self.store.get()['state']
            self.assertEqual(state['revision'], initial + 12)
            self.assertEqual(set(state['objects']), {'n' + str(i) for i in range(12)})
            self.assertEqual(len(calls), 24)
            self.assertTrue(retries, 'The fixture must exercise the busy/retry branch')
            before = len(calls)
            self.assertEqual(self.send(command('n0'))[0], 200)
            self.assertEqual(len(calls), before)
        self.assertEqual(server.Store(self.path).get()['state'], state)


if __name__ == '__main__':
    unittest.main(verbosity=2)
