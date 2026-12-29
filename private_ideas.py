"""Board-scoped idea collection. Only view() crosses the private boundary.

Persistence shares the board checkpoint so reveal and its final idea set have
one commit point. Filesystem administrators are outside this access model.
"""
import copy
import hashlib
import json
import secrets
from http.cookies import SimpleCookie

from language import tr
from sharing import AccessError


class IdeaError(ValueError):
    def __init__(self, message, status=400, code='ideas'):
        super().__init__(message)
        self.status, self.code = status, code


def fail(message, status=409):
    raise IdeaError(message, status)


def initial():
    return {'revision': 0, 'phase': 'idle', 'sessionId': None, 'ideas': {},
            'participants': {}, 'receipts': {}}


def cookie_name(board, token):
    # Keep the participant when navigating between boards or invitations.
    scope = hashlib.sha256((board + ':' + token).encode()).hexdigest()[:24]
    return 'meluet_participant_' + scope


def participant(headers, board, token):
    supplied = headers.get('X-Meluet-Participant')
    if supplied is not None:
        return supplied
    cookie = SimpleCookie()
    try:
        cookie.load(headers.get('Cookie', ''))
    except Exception:
        return ''
    name = cookie_name(board, token)
    return cookie[name].value if name in cookie else ''


def identity(data, sharing, token, board, secret):
    # A child never grants rights on its own. Authorization headers win over
    # an old owner cookie, following the board's existing credential policy.
    who = sharing.identity(token, board)
    key = sharing.key(secret)
    entry = data['participants'].get(key)
    if not entry or entry != {'parent': sharing.key(token), 'board': board}:
        raise AccessError(tr(
            'Rejoin the idea collection in this browser.',
            'Подключитесь к сбору в этом браузере заново.'))
    return who, key


def view(data, who, key=None):
    result = {k: data[k] for k in ('revision', 'phase', 'sessionId')}
    result.update(role=who['role'], ideas=[])
    if key and data['phase'] == 'collecting':
        result['ideas'] = [{k: copy.deepcopy(v) for k, v in idea.items() if k != 'participant'}
                           for idea in data['ideas'].values() if idea['participant'] == key]
    # Counts and timing could identify contributors in small groups; omit both.
    return result


def execute(store, sharing, token, board, secret, payload, write, pack):
    import engine
    with sharing.lock, store.changed:
        who = sharing.identity(token, board)
        if not sharing.data['enabled']:
            raise AccessError(tr(
                'Enable secure sharing to collect ideas privately.',
                'Для приватного сбора включите безопасный обмен.'))
        data = copy.deepcopy(store.state.get('_privateIdeas', initial()))
        action = payload.get('action')
        allowed = {'action', 'opId', 'revision', 'sessionId', 'ideaId', 'version', 'text'}
        if set(payload) - allowed:
            fail(tr('Unknown request field.', 'Неизвестное поле запроса.'), 400)
        cookie = None
        if action == 'join':
            # Reuse only a child bound to this exact parent and board.
            try:
                _, key = identity(data, sharing, token, board, secret)
                return view(data, who, key), None
            except AccessError:
                pass
            if len(data['participants']) >= 2000:
                fail(tr(
                    'The participant limit has been reached. Contact the board owner.',
                    'Лимит участников. Обратитесь к владельцу.'), 400)
            cookie = secrets.token_urlsafe(32)
            data['participants'][sharing.key(cookie)] = {'parent': sharing.key(token), 'board': board}
            key = sharing.key(cookie)
        else:
            who, key = identity(data, sharing, token, board, secret)
            if action in ('start', 'reveal', 'cancel'):
                if who['role'] != 'owner':
                    raise AccessError(tr(
                        'Only the board owner can manage idea collection.',
                        'Сбором управляет только владелец доски.'))
            elif action in ('create', 'update', 'delete'):
                if who['role'] not in ('owner', 'editor'):
                    raise AccessError(tr(
                        'Only editors and the owner can add or change ideas.',
                        'Идеи добавляет редактор или владелец.'))
            else:
                fail(tr('Unknown idea collection action.', 'Неизвестное действие сбора.'), 400)
            if not engine.identifier(payload.get('opId')):
                fail(tr('An opId is required.', 'Нужен opId.'), 400)
            fingerprint = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False,
                                                    allow_nan=False).encode()).hexdigest()
            receipt = key + ':' + payload['opId']
            old = data['receipts'].get(receipt)
            if old:
                if old != fingerprint:
                    fail(tr(
                        'This opId was already used for a different request.',
                        'opId уже использован для другого запроса.'))
                store._flush()
                return view(data, who, key), None
            if action == 'start':
                engine.cas(data['revision'], payload.get('revision'), tr(
                    'The idea collection has changed.',
                    'Состояние сбора изменилось.'))
                if data['phase'] == 'collecting':
                    fail(tr('Idea collection is already in progress.', 'Сбор уже идёт.'))
                data.update(phase='collecting', sessionId=secrets.token_hex(16), ideas={})
            else:
                if payload.get('sessionId') != data['sessionId'] or data['phase'] != 'collecting':
                    fail(tr(
                        'This collection is closed. Save your draft locally before starting another one.',
                        'Этот сбор уже закрыт. Сохраните локальный текст перед новым сбором.'))
                if action in ('reveal', 'cancel'):
                    engine.cas(data['revision'], payload.get('revision'), tr(
                        'The idea collection has changed.',
                        'Состояние сбора изменилось.'))
                    data['phase'] = 'revealed' if action == 'reveal' else 'cancelled'
                elif action == 'create':
                    if not isinstance(payload.get('text'), str) or not payload['text'].strip() or len(payload['text']) > 20000:
                        fail(tr(
                            'Enter an idea between 1 and 20,000 characters long.',
                            'Введите идею от 1 до 20 000 символов.'), 400)
                    if len(data['ideas']) >= 500:
                        fail(tr(
                            'Each collection can contain up to 500 ideas.',
                            'В одном сборе допускается до 500 идей.'), 400)
                    idea_id = secrets.token_hex(16)
                    data['ideas'][idea_id] = dict(ideaId=idea_id, text=payload['text'], version=1, participant=key)
                else:
                    idea = data['ideas'].get(payload.get('ideaId'))
                    if not idea or idea['participant'] != key:
                        fail(tr('This idea is unavailable.', 'Идея недоступна.'), 404)
                    engine.cas(idea['version'], payload.get('version'), tr(
                        'This idea changed in another window. Your draft is still here.',
                        'Идея изменена в другом окне. Ваш текст оставлен локально.'))
                    if action == 'delete':
                        del data['ideas'][idea['ideaId']]
                    else:
                        if not isinstance(payload.get('text'), str) or not payload['text'].strip() or len(payload['text']) > 20000:
                            fail(tr(
                                'Enter an idea between 1 and 20,000 characters long.',
                                'Введите идею от 1 до 20 000 символов.'), 400)
                        idea.update(text=payload['text'], version=idea['version'] + 1)
            data['revision'] += 1
            data['receipts'][receipt] = fingerprint
            # Reject rather than evict replay protection for an old session.
            if len(data['receipts']) > 20000:
                fail(tr(
                    'The limit for private idea collection operations has been reached.',
                    'Достигнут лимит операций приватного сбора.'), 400)
        candidate = copy.deepcopy(store.state)
        if action == 'reveal' and data['ideas']:
            changes = []
            for index, idea in enumerate(data['ideas'].values()):
                obj_id = 'idea_' + data['sessionId'] + '_' + idea['ideaId']
                changes.append({'action': 'create', 'object': dict(id=obj_id, type='sticky',
                    text=idea['text'], x=(index % 5) * 260, y=900 + (index // 5) * 200,
                    w=240, h=180, color='yellow', meetingSource='private-collection:' + data['sessionId'])})
            candidate = engine.apply_operation(candidate, dict(type='batch', actor='private_publish',
                opId=data['sessionId'], revision=candidate['revision'], changes=changes))
        else:
            candidate['revision'] = max(candidate['revision'], candidate.get('_revisionFloor', 0)) + 1
        if action in ('cancel', 'reveal'):
            data['ideas'] = {}
        candidate['_privateIdeas'] = data
        engine.validate_state(candidate)
        store._flush()
        # The complete checkpoint is the transaction: reveal state and published
        # objects cannot disagree after a crash. Main is a recoverable second copy.
        checkpoint = pack(candidate)
        write(store.backup, checkpoint)
        store.state = candidate
        store.recovered = False
        store.pending = (store.path, checkpoint)
        store.changed.notify_all()
        store._flush()
        result = view(data, who, key)
        if cookie:
            result['participantCredential'] = cookie
        return result, cookie


def read(store, sharing, token, board, secret):
    with sharing.lock, store.changed:
        who = sharing.identity(token, board)
        data = store.state.get('_privateIdeas', initial())
        # Phase is readable without joining, drafts never are.
        if not secret:
            return view(data, who)
        who, key = identity(data, sharing, token, board, secret)
        return view(data, who, key)
