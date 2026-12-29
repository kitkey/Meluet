"""Verify the documented MCP demo against a disposable server, including restart."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'examples'))
import server
import podcast
from mcp_server import Board


@contextlib.contextmanager
def local_server(data):
    http = server.Server(0, None)
    try:
        http.store = server.Store(data / 'state.json')
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{http.server_port}'
        finally:
            http.shutdown()
            thread.join(5)
    finally:
        http.server_close()


class PodcastTest(unittest.TestCase):
    def test_ui_language_does_not_change_board_data(self):
        # UI locale is explicit per request. A Russian browser still starts in English.
        with tempfile.TemporaryDirectory() as tmp, local_server(Path(tmp)) as url:
            def request(path, lang=None):
                hdr = {'Accept-Language': 'ru-RU'}
                if lang is not None:
                    hdr['X-Meluet-Language'] = lang
                try:
                    result = build_opener(ProxyHandler({})).open(Request(url + path, headers=hdr), timeout=5)
                except HTTPError as exc:
                    result = exc
                with result:
                    return result.status, result.read().decode('utf-8')

            self.assertIn('<html lang="en">', request('/')[1])
            self.assertEqual(request('/i18n.js')[0], 200)
            before = json.loads(request('/api/state')[1])['state']
            self.assertEqual(before['title'], 'Podcast launch')

            def verify(lang):
                demo = json.loads(request('/demo.json', lang)[1])
                title, objects = podcast.podcast_map(english=lang != 'ru')
                self.assertEqual((demo['title'], demo['objects']), (title, objects))
                status, error = request('/api/state?board=invalid', lang)
                self.assertEqual(status, 400)
                self.assertEqual(json.loads(error)['error'], 'Некорректный номер доски.'
                                 if lang == 'ru' else 'Invalid board ID.')

            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(verify, [None, 'ru', 'other', 'en'] * 2))
            self.assertEqual(before, json.loads(request('/api/state', 'ru')[1])['state'])

    def test_example_and_restart(self):
        demo = json.loads((ROOT / 'demo.json').read_text('utf-8'))
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'MELUET_ACCESS_TOKEN': ''}):
            with local_server(Path(tmp)) as url:
                initial = Board(url).state()
                with contextlib.redirect_stdout(io.StringIO()) as output:
                    self.assertEqual(podcast.create(url), demo)
                selected = output.getvalue().strip().split('board=')[-1]
                board = Board(url, board=selected)
                before = board.state()
                self.assertEqual(len(before['objects']), 41)
                change = {'text': 'Другой гость'}
                board.edit(['plan_1'], change)
                self.assertEqual(board.state(), before)
                board.edit(['plan_1'], change, dry_run=False, expected_revision=before['revision'])
                after = board.state()
                self.assertEqual(after['objects']['plan_1']['text'], change['text'])
                self.assertEqual(Board(url).state(), initial)
            with local_server(Path(tmp)) as url:
                self.assertEqual(Board(url, board=selected).state(), after)
                self.assertEqual(Board(url).state(), initial)


    def test_move_then_reschedule(self):
        for english in (False, True):
            with self.subTest(english=english), tempfile.TemporaryDirectory() as tmp, \
                    patch.dict(os.environ, {'MELUET_ACCESS_TOKEN': ''}), local_server(Path(tmp)) as url:
                output = io.StringIO()
                moved = {}

                def drag_and_continue(prompt):
                    board_id = output.getvalue().splitlines()[0].split('board=')[-1]
                    board = Board(url, board=board_id)
                    before = board.state()
                    marker = 'Thursday' if english else 'четверг'
                    self.assertIn(marker, before['objects']['release_2']['text'])
                    board.edit(['release_1'], {'x': 1072}, dry_run=False,
                               expected_revision=before['revision'])
                    moved.update(board.state()['objects'])
                    return ''

                with contextlib.redirect_stdout(output), patch('builtins.input', side_effect=drag_and_continue):
                    podcast.create(url, english=english, interactive=True)
                board_id = output.getvalue().splitlines()[0].split('board=')[-1]
                updated = Board(url, board=board_id).state()['objects']
                self.assertEqual(len(updated), 41)
                self.assertEqual(moved.keys(), updated.keys())
                self.assertEqual({k for k in updated if moved[k] != updated[k]}, {'release_2'})
                self.assertEqual(updated['release_1']['x'], 1072)
                self.assertIn('Friday' if english else 'пятницу', updated['release_2']['text'])

    def test_reschedule_preserves_a_manual_date(self):
        calls = []

        def inspect_only(name, **kwargs):
            calls.append(name)
            return {'objects': {'release_2': {'text': 'Saturday'}}}

        with patch('builtins.input', return_value=''), self.assertRaisesRegex(RuntimeError, 'No date'):
            podcast.reschedule(inspect_only, 'Thursday', english=True)
        self.assertEqual(calls, ['board_inspect'])


    def test_editable_png_examples(self):
        for english, locale in ((False, 'ru'), (True, 'en')):
            with self.subTest(locale=locale):
                data = (ROOT / 'examples' / f'podcast.{locale}.png').read_bytes()
                self.assertEqual(data[:8], b'\x89PNG\r\n\x1a\n')
                pos = 8
                boards = []
                while pos < len(data):
                    length = int.from_bytes(data[pos:pos + 4], 'big')
                    tag = data[pos + 4:pos + 8]
                    body = data[pos + 8:pos + 8 + length]
                    pos += 12 + length
                    if tag == b'iTXt' and b'sbor-board' in body:
                        boards.append(json.loads(body[body.index(b'{'):])['board'])
                self.assertEqual(len(boards), 1)
                board = boards[0]
                self.assertEqual(board['voting']['votes'], {})
                for obj in board['objects'].values():
                    obj.pop('version', None)
                self.assertEqual((board['title'], board['objects']), podcast.podcast_map(english))


if __name__ == '__main__':
    unittest.main()
