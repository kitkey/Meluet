"""Assemble the editable first board. Writes only to an explicitly supplied loopback server."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import urllib.parse

TITLE = 'Старт подкаста'
INK = '#173b34'


def map_objects():
    objects = {}

    def add(key, kind, x, y, w, h, text, **opts):
        opts.setdefault('color', 'yellow')
        objects[key] = dict(id=key, type=kind, x=x, y=y, w=w, h=h, text=text, **opts)

    def link(a, b, color, side, flip, offset, width):
        key = f'path_{a}_{b}'
        objects[key] = {
            'id': key, 'type': 'edge', 'from': a, 'to': b,
            'stroke': color, 'strokeWidth': width, 'arrow': 'none',
            'route': 'curve',
            'fromPort': {'side': side, 'offset': offset},
            'toPort': {'side': flip, 'offset': .50},
        }

    def wave():
        heights = (6, 14, 24, 10, 35, 44, 20, 33, 54, 27, 38, 23, 11, 20, 6)
        for i, height in enumerate(heights):
            add(f'bar_{i}', 'shape', 541 + i * 8, 262 - height / 2, 5, height, '',
                shape='round', fill='#ffbc74' if i in (4, 5, 6, 7, 8, 9) else '#a7e4c9',
                stroke='none', strokeWidth=0, group='show', z=4)

    add('show', 'shape', 481, 212, 236, 166, '\nПосле шести', shape='round',
        fontSize=30, stroke='none', fill=INK, ink='#fffdf2', align='center',
        mindParent='', group='show', z=3)
    wave()
    add('subtitle', 'text', 457, 392, 284, 54, 'Подкаст о смене профессии', fontSize=18,
        ink=INK, align='center', group='show', z=4)
    for name, heading, side, top, color, stroke, fill, text1, text2 in [
        ('plan', 'Формат', -1, 0, 'yellow', '#b28830', '#fff2ce',
         'Один гость,\nодна история', '25 минут без\nрекламных пауз'),
        ('guests', 'Герои', 1, 0, 'green', '#409476', '#e3f6eb',
         'Как инженер\nстал пекарем', 'Почему врач ушла\nв разработку'),
        ('studio', 'Запись', -1, 312, 'lilac', '#8d79be', '#eee7fb',
         'Проверить звук\nв наушниках', 'Записать минуту\nтишины в студии'),
        ('release', 'Выпуск', 1, 312, 'pink', '#c87455', '#ffe4d7',
         'Собрать тизер\nна 30 секунд', 'Выложить пилот\nв четверг утром'),
    ]:
        left = side < 0
        out, back = ('left', 'right') if left else ('right', 'left')
        row = 1 if top else -1
        add(name, 'shape', 266 if left else 776, top+106, 156, 66, heading, shape='round',
            stroke=stroke, fill=fill, ink=INK, strokeWidth=2, fontSize=23, mindParent='show', z=2)
        link('show', name, stroke, out, back, .5+row*.23, 4)
        for n, text in enumerate([text1, text2]):
            k = f'{name}_{n+1}'
            x = (19 if n==0 else 0) if left else (980 if n==0 else 999)
            add(k, 'sticky', x, top+5+150*n, 199, 116, text, color=color, align='center',
                ink=INK, fontSize=18, rotation=(-2 if n==0 else 1.6)*side*row, mindParent=name)
            link(name, k, stroke, out, back, .30+n*.40, 2.5)
    return objects


def podcast_map(english=True):
    items = map_objects()
    if not english:
        return TITLE, items
    labels = {
        'show': '\nAfter Six', 'subtitle': 'A podcast about changing careers',
        'plan': 'Format', 'guests': 'Guests', 'studio': 'Recording', 'release': 'Launch',
        'plan_1': 'One guest,\none story', 'plan_2': '25 minutes,\nno ad breaks',
        'guests_1': 'The engineer\nwho became a baker',
        'guests_2': 'Why a doctor\nswitched to coding',
        'studio_1': 'Check the mix\non headphones',
        'studio_2': 'Record a minute\nof room tone',
        'release_1': 'Cut a 30-second\ntrailer',
        'release_2': 'Publish the pilot\non Thursday',
    }
    for key, text in labels.items():
        items[key]['text'] = text
    items['subtitle']['fontSize'] = 16
    return 'Podcast launch', items


def reschedule(call, original, english):
    """Update just the date, using the revision *after* the manual edit."""
    prompt = ('Move the trailer note in your browser. Come back here and press Enter to move the launch to Friday.'
              if english else 'Передвиньте стикер с тизером в браузере. Вернитесь сюда и нажмите Enter, чтобы перенести выпуск на пятницу.')
    input(prompt + '\n')
    current = call('board_inspect')
    note = current['objects'].get('release_2')
    if not note or note.get('text') != original:
        raise RuntimeError('The launch note was deleted or edited. No date was changed.')
    text = 'Publish the pilot\non Friday' if english else 'Выложить пилот\nв пятницу утром'
    for preview in (True, False):
        call('board_edit', ids=['release_2'], patch={'text': text}, dry_run=preview,
             expected_revision=current['revision'])
    saved = call('board_inspect')['objects']
    old = current['objects']
    changed = {key for key in old.keys() | saved.keys() if old.get(key) != saved.get(key)}
    if changed != {'release_2'} or saved['release_2']['text'] != text:
        raise RuntimeError('Another change was detected. Inspect the new board.')
    print('Moved the launch to Friday. All other objects are unchanged.' if english else
          'Выпуск в пятницу. Остальные объекты остались на месте.')


def create(url, *, english=True, interactive=False):
    endpoint = urllib.parse.urlsplit(url)
    if endpoint.hostname != '127.0.0.1' or endpoint.scheme != 'http' or not endpoint.port:
        raise ValueError('Specify a loopback URL including the port.')
    src = Path(__file__).resolve().parents[1]
    command = [sys.executable, '-B', str(src/'mcp_server.py'), '--url', url]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding='utf-8') as client:
        seq = 0

        def rpc(method, **params):
            nonlocal seq
            seq += 1
            request = {'jsonrpc': '2.0', 'id': seq, 'method': method, 'params': params}
            print(json.dumps(request), file=client.stdin, flush=True)
            response = json.loads(client.stdout.readline())
            if response.get('error'):
                raise RuntimeError(response['error'])
            return response['result']

        def call(name, **arguments):
            reply = rpc('tools/call', name=name, arguments=arguments)
            result = json.loads(reply['content'][0]['text'])
            if reply['isError']:
                raise RuntimeError(result)
            return result

        try:
            rpc('initialize', protocolVersion='2025-03-26', capabilities={},
                clientInfo={'name': 'meluet-example', 'version': '1'})
            title, objects = podcast_map(english)
            call('board_create', title=title, dry_run=True)
            board = call('board_create', title=title, select=True, dry_run=False)
            fresh = call('board_inspect')
            if fresh['count']:
                raise RuntimeError('Expected an empty new board.')
            ops = [dict(action='create', object=obj) for obj in objects.values()]
            for preview in (True, False):
                call('board_batch', changes=ops, dry_run=preview, expected_revision=fresh['revision'])
            observed = call('board_inspect')['objects']
            for obj in observed.values():
                obj.pop('version', None)
            if observed != objects:
                raise RuntimeError('Saved data differs from the preview.')
            print(board['url'], flush=True)
            if interactive:
                reschedule(call, observed['release_2']['text'], english)
                observed = call('board_inspect')['objects']
                for obj in observed.values():
                    obj.pop('version', None)
            return dict(title=title, objects=observed)
        finally:
            client.stdin.close()
            client.wait(timeout=5)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Create a separate podcast map on a running Meluet instance.')
    parser.add_argument('--url', required=True, help='http://127.0.0.1:18776')
    language = parser.add_mutually_exclusive_group()
    language.add_argument('--english', dest='english', action='store_true', help='Use English text (default).')
    language.add_argument('--russian', dest='english', action='store_false', help='Use Russian text on the map.')
    parser.set_defaults(english=True)
    parser.add_argument('--interactive', action='store_true', help='Wait for Enter and reschedule the pilot via MCP.')
    args = parser.parse_args()
    create(args.url, english=args.english, interactive=args.interactive)
