"""Independent localhost integration checks. Run: python -m unittest discover -s tests -p test_api.py -v."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import uuid

ROOT = Path(__file__).resolve().parents[1]


class HTTPIntegration(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="api-", dir=ROOT / "tests")
        self.data = Path(self.tmp.name)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.origin = f"http://127.0.0.1:{self.port}"
        self.process = None
        self.addCleanup(self.cleanup)
        self.start()

    def start(self):
        # Keep the child process log outside the data fixture. On Windows,
        # inherited handles can outlive the launcher during teardown.
        self.log = tempfile.TemporaryFile(mode="w+b")
        self.process = subprocess.Popen(
            [sys.executable, "-B", str(ROOT / "server.py"), "--port", str(self.port),
             "--data-dir", str(self.data)], cwd=ROOT, stdout=self.log, stderr=self.log,
        )
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                self.log.seek(0)
                self.fail(self.log.read().decode("utf-8", errors="replace"))
            try:
                if self.request("GET", "/api/health")[0] == 200:
                    return
            except OSError:
                pass
            time.sleep(.05)
        self.fail("Server did not start in eight seconds")

    def stop(self):
        if self.process is not None and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
        if hasattr(self, "log"):
            self.log.close()

    def cleanup(self):
        self.stop()
        self.tmp.cleanup()

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        actual = {"Origin": self.origin}
        if body is not None:
            actual["Content-Type"] = "application/json"
            if not isinstance(body, bytes):
                body = json.dumps(body).encode("utf-8")
        actual.update(headers or {})
        try:
            conn.request(method, path, body=body, headers=actual)
            response = conn.getresponse()
            raw = response.read()
            return response.status, json.loads(raw)
        finally:
            conn.close()

    def state(self):
        status, response = self.request("GET", "/api/state?wait=0")
        self.assertEqual(status, 200, response)
        self.assertIsInstance(response["now"], (int, float))
        return response["state"]

    def retry_request(self, method, path, command, deadline=30):
        """Match the sync client: a transport retry retains the exact receipt."""
        end = time.monotonic() + deadline
        while True:
            try:
                result = self.request(method, path, command)
                if result[0] != 503:
                    return result
            except (TimeoutError, ConnectionError):
                if time.monotonic() >= end:
                    raise
            if time.monotonic() >= end:
                self.fail('Durable write did not finish within the retry deadline')
            time.sleep(.05)

    def op(self, actor="alice", expected=200, **command):
        command = {"actor": actor, "opId": uuid.uuid4().hex, **command}
        status, body = self.retry_request("POST", "/api/op", command)
        self.assertEqual(status, expected, body)
        return body

    def create(self, ident, actor="alice"):
        return self.op(actor, type="batch", changes=[{"action": "create", "object": {
            "id": ident, "type": "sticky", "x": 10, "y": 20, "w": 180,
            "h": 140, "text": "Synthetic note", "color": "yellow"}}])["state"]

    def clean_board(self):
        s = self.state()
        return self.op(type="replace", revision=s["revision"],
                       board={"title": "Integration board", "objects": {}})["state"]

    def test_roundtrip_conflict_and_atomic_batch(self):
        self.clean_board()
        s = self.create("note1")
        version = s["objects"]["note1"]["version"]
        updated = self.op(type="batch", changes=[{"action": "update", "id": "note1",
                          "version": version, "patch": {"text": "Updated"}}])["state"]
        conflict = self.op("bob", expected=409, type="batch", changes=[{
            "action": "update", "id": "note1", "version": version, "patch": {"x": 90}}])
        self.assertIn("error", conflict)
        self.assertEqual(self.state(), updated)
        self.op(expected=400, type="batch", changes=[
            {"action": "update", "id": "note1", "version": updated["objects"]["note1"]["version"], "patch": {"text": "Must roll back"}},
            {"action": "create", "object": {"id": "bad", "type": "unknown"}}])
        self.assertEqual(self.state(), updated)

    def test_concurrent_independent_writes_and_retry_dedup(self):
        initial = self.clean_board()
        commands = [{"actor": f"actor{i}", "opId": uuid.uuid4().hex, "type": "batch", "changes": [
            {"action": "create", "object": {"id": f"n{i}", "type": "sticky", "x": 10, "y": 20,
             "w": 180, "h": 140, "text": "Synthetic note", "color": "yellow"}}]} for i in range(12)]
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda cmd: self.retry_request('POST', '/api/op', cmd), commands))
        self.assertTrue(all(status == 200 for status, _ in results), results)
        s = self.state()
        self.assertEqual(len(s["objects"]), 12)
        self.assertEqual(s['revision'], initial['revision'] + 12)
        command = {"actor": "alice", "opId": "same-retry", "type": "rename",
                   "title": "Renamed once", "revision": s["revision"]}
        first = self.retry_request("POST", "/api/op", command)
        second = self.retry_request("POST", "/api/op", command)
        self.assertEqual(first[0], 200, first)
        self.assertEqual(second[0], 200, second)
        self.assertEqual(first[1]["state"], second[1]["state"])

    def test_same_object_race_has_one_winner(self):
        self.clean_board()
        s = self.create("race")
        version = s["objects"]["race"]["version"]
        def update(i):
            return self.retry_request("POST", "/api/op", {"actor": str(i), "opId": uuid.uuid4().hex,
                "type": "batch", "changes": [{"action": "update", "id": "race",
                "version": version, "patch": {"text": str(i)}}]})[0]
        with ThreadPoolExecutor(max_workers=6) as pool:
            statuses = list(pool.map(update, range(6)))
        self.assertEqual(statuses.count(200), 1, statuses)
        self.assertEqual(statuses.count(409), 5, statuses)

    def test_personal_undo_preserves_other_client(self):
        self.clean_board()
        self.create("alice-note")
        self.create("bob-note", "bob")
        s = self.op(type="undo")["state"]
        self.assertNotIn("alice-note", s["objects"])
        self.assertIn("bob-note", s["objects"])

    def test_guarded_undo_cannot_overwrite_foreign_edit(self):
        self.clean_board()
        s = self.create("shared")
        s = self.op("bob", type="batch", changes=[{"action": "update", "id": "shared",
                    "version": s["objects"]["shared"]["version"], "patch": {"text": "Bob edited"}}])["state"]
        status, response = self.request("POST", "/api/op", {
            "actor": "alice", "opId": uuid.uuid4().hex, "type": "undo"})
        self.assertIn(status, (400, 409), response)
        self.assertEqual(self.state(), s)

    def test_import_export_roundtrip_and_timer_conflicts(self):
        self.clean_board()
        s = self.create("exported")
        board = {"title": s["title"], "objects": s["objects"], "voting": s["voting"]}
        imported = self.op(type="replace", revision=s["revision"], board=board)["state"]
        self.assertEqual(imported["objects"]["exported"]["text"], "Synthetic note")
        self.assertGreater(imported["objects"]["exported"]["version"], s["objects"]["exported"]["version"])
        version = imported["timer"]["version"]
        started = self.op(type="timer", action="start", seconds=60, version=version)["state"]
        self.assertIsNotNone(started["timer"]["endAt"])
        self.op("bob", expected=409, type="timer", action="reset", version=version)
        paused = self.op(type="timer", action="pause", version=started["timer"]["version"])["state"]
        self.assertIsNone(paused["timer"]["endAt"])
        self.assertGreater(paused["timer"]["remaining"], 55)

    def test_vote_limit_under_concurrent_requests(self):
        self.clean_board()
        for i in range(5):
            self.create(f"v{i}")
        s = self.state()
        s = self.op(type="startVote", limit=2, round=s["voting"]["round"])["state"]
        round_id = s["voting"]["round"]
        def vote(i):
            return self.retry_request("POST", "/api/op", {"actor": "voter", "opId": uuid.uuid4().hex,
                               "type": "vote", "round": round_id, "id": f"v{i}"})[0]
        with ThreadPoolExecutor(max_workers=5) as pool:
            statuses = list(pool.map(vote, range(5)))
        self.assertEqual(statuses.count(200), 2, statuses)
        self.assertEqual(len(self.state()["voting"]["votes"]["voter"]), 2)

    def test_long_poll_notification_and_disconnected_waiter(self):
        self.clean_board()
        revision = self.state()["revision"]
        with ThreadPoolExecutor(max_workers=1) as pool:
            waiter = pool.submit(self.request, "GET", f"/api/state?since={revision}&wait=3")
            time.sleep(.15)
            self.create("wake")
            status, body = waiter.result(timeout=4)
        self.assertEqual(status, 200)
        self.assertIn("wake", body["state"]["objects"])
        sock = socket.create_connection(("127.0.0.1", self.port), timeout=2)
        sock.sendall(f"GET /api/state?since={body['state']['revision']}&wait=2 HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n\r\n".encode())
        sock.close()
        self.create("after-disconnect")
        self.assertIn("after-disconnect", self.state()["objects"])

    def test_restart_recovers_acknowledged_state(self):
        self.clean_board()
        expected = self.create("durable")
        self.stop()
        self.start()
        self.assertEqual(self.state(), expected)

    def test_corrupt_primary_recovers_latest_acknowledged_state(self):
        self.clean_board()
        self.create("before")
        expected = self.create("after")
        self.stop()
        files = list(self.data.glob("*.json"))
        primary = self.data / "state.json"
        self.assertIn(primary, files)
        primary.write_text("{broken", encoding="utf-8")
        self.start()
        self.assertEqual(self.state(), expected)

    def test_validation_presence_and_same_origin(self):
        self.assertEqual(self.request("GET", "/api/health")[1]["app"], "whiteboard_2612")
        self.assertEqual(self.request("GET", "/missing")[0], 404)
        self.assertEqual(self.request("POST", "/api/op", b"{bad")[0], 400)
        self.assertEqual(self.request("POST", "/api/op", {}, {"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.request("POST", "/api/op", {}, {"Origin": "http://other.invalid"})[0], 403)
        self.assertEqual(self.request("GET", "/api/state", headers={"Host": "other.invalid"})[0], 403)
        status, body = self.request("POST", "/api/presence", {
            "actor": "alice", "name": "Test client", "color": "#6244db", "x": None, "y": None})
        self.assertEqual(status, 200, body)
        self.assertTrue(any(peer["actor"] == "alice" for peer in body["peers"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
