"""Private task estimation. Only view() crosses the score privacy boundary."""
import copy
import hashlib
import json
import secrets
import statistics
from http.cookies import SimpleCookie
from language import tr
from sharing import AccessError

SCALE = (0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89)
SCALES = {
    'points': dict(label='Story points', values=SCALE,
        description=(
            'Estimate relative effort in points. For a task card, the final score updates the estimate on the card.',
            'Относительная сложность в баллах. У карточки «Задача» итог записывается в её числовую оценку.')),
    'tshirt': dict(label='T-shirt', values=('XS', 'S', 'M', 'L', 'XL', 'XXL'),
        description=(
            "Estimate size from XS to XXL. The result stays in this round and leaves the card's numeric estimate unchanged.",
            'Относительный размер от XS до XXL. Итог остаётся в раунде; числовые баллы карточки не меняются.')),
}

class EstimateError(ValueError):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.status, self.code = status, 'estimate'

def fail(message, status=409):
    raise EstimateError(message, status)

def initial():
    return dict(revision=0, phase='idle', sessionId=None, task=None, scores={},
                final=None, participants={}, receipts={}, scaleId='points')

def cookie_name(board, token):
    return 'meluet_estimate_' + hashlib.sha256((board + ':' + token).encode()).hexdigest()[:24]

def participant(headers, board, token):
    supplied = headers.get('X-Meluet-Estimate-Participant')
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
    who = sharing.identity(token, board)
    if not isinstance(secret, str) or len(secret) != 43:
        raise AccessError(tr(
            'Rejoin the estimation round in this browser.',
            'Подключитесь к оценке в этом браузере заново.'))
    key = sharing.key(secret)
    if data['participants'].get(key) != {'parent': sharing.key(token), 'board': board}:
        raise AccessError(tr(
            'Rejoin the estimation round in this browser.',
            'Подключитесь к оценке в этом браузере заново.'))
    return who, key

def valid_score(value, unknown=True, scale_id='points'):
    if scale_id == 'points':
        return type(value) is int and value in SCALE or unknown and value == '?'
    return type(value) is str and (value in SCALES['tshirt']['values'] or unknown and value == '?')

def target_current(data, state):
    task = data['task']
    target = state['objects'].get(task['id']) if task else None
    expected = data.get('finalTargetVersion') or (task['version'] if task else None)
    return bool(target and target['type'] == task['type'] and target['version'] == expected)

def view(data, who, state, key=None):
    result = {k: copy.deepcopy(data[k]) for k in ('revision', 'phase', 'sessionId', 'task')}
    scale_id = data.get('scaleId', 'points')
    scale = SCALES[scale_id]
    if result['task'] is not None and result['task'].get('title') == '':
        result['task']['title'] = tr('Untitled', 'Без названия')
    result.update(role=who['role'], scaleId=scale_id, scaleLabel=scale['label'],
                  scaleDescription=tr(*scale['description']), scale=list(scale['values']) + ['?'], own=None,
                  targetCurrent=target_current(data, state))
    if key and data['phase'] == 'collecting' and key in data['scores']:
        result['own'] = copy.deepcopy(data['scores'][key])
    # Even owner never receives other participants' scores before reveal.
    if data['phase'] in ('revealed', 'finalized'):
        scores = [score['value'] for score in data['scores'].values()]
        numeric = [value for value in scores if type(value) is int]
        result['result'] = dict(count=len(scores), unknown=scores.count('?'),
            histogram=[dict(value=value, count=scores.count(value)) for value in list(scale['values'])+['?'] if value in scores],
            minimum=min(numeric) if numeric else None, maximum=max(numeric) if numeric else None,
            median=statistics.median(numeric) if numeric else None,
            mean=round(statistics.mean(numeric), 1) if numeric else None,
            final=data['final'])
        if scale_id == 'tshirt':
            ordered = sorted((value for value in scores if value != '?'), key=scale['values'].index)
            middle = len(ordered) // 2
            median = ordered[middle] if ordered and (len(ordered) % 2 or ordered[middle-1] == ordered[middle]) else ordered[middle-1] + '–' + ordered[middle] if ordered else None
            result['result'].update(minimum=ordered[0] if ordered else None, maximum=ordered[-1] if ordered else None, median=median, mean=None)
    return result

def authorize(sharing, token, board):
    who = sharing.identity(token, board)
    if not sharing.data['enabled']:
        raise AccessError(tr(
            'Open Share and enable secure sharing to collect private estimates.',
            'Для скрытых оценок включите безопасный обмен через «Поделиться».'))
    return who

def read(store, sharing, token, board, secret):
    with sharing.lock, store.changed:
        who = authorize(sharing, token, board)
        data = store.state.get('_privateEstimate', initial())
        key = None
        if secret:
            who, key = identity(data, sharing, token, board, secret)
        return view(data, who, store.state, key)

def execute(store, sharing, token, board, secret, payload, write, pack):
    import engine
    with sharing.lock, store.changed:
        who = authorize(sharing, token, board)
        if not isinstance(payload, dict):
            fail(tr('The request must be a JSON object.', 'Нужен JSON-объект.'), 400)
        if set(payload) - {'action', 'opId', 'revision', 'sessionId', 'objectId', 'objectVersion', 'value', 'version', 'scaleId'}:
            fail(tr('Unknown request field.', 'Неизвестное поле запроса.'), 400)
        action = payload.get('action')
        if action != 'start' and 'scaleId' in payload:
            fail(tr(
                'Choose the scale when starting a new round.',
                'Шкала задаётся только при старте нового раунда.'), 400)
        data = copy.deepcopy(store.state.get('_privateEstimate', initial()))
        cookie = None
        if action == 'join':
            if who['role'] not in ('owner', 'editor'):
                raise AccessError(tr(
                    'Only editors and the owner can submit estimates. You can watch without joining.',
                    'Оценивать могут редактор и владелец; просмотр доступен без подключения.'))
            try:
                _, key = identity(data, sharing, token, board, secret)
                return view(data, who, store.state, key), None
            except AccessError:
                pass
            if len(data['participants']) >= 2000:
                fail(tr('The participant limit has been reached.', 'Достигнут лимит участников.'), 400)
            cookie = secrets.token_urlsafe(32)
            key = sharing.key(cookie)
            data['participants'][key] = dict(parent=sharing.key(token), board=board)
        else:
            who, key = identity(data, sharing, token, board, secret)
            if action in ('start', 'reveal', 'cancel', 'finalize'):
                if who['role'] != 'owner':
                    raise AccessError(tr(
                        'Only the owner can manage the round and set the final estimate.',
                        'Раундом и итогом управляет только владелец.'))
            elif action == 'score':
                if who['role'] not in ('owner', 'editor'):
                    raise AccessError(tr(
                        'Only editors and the owner can submit estimates.',
                        'Оценивать могут редактор и владелец.'))
            else:
                fail(tr('Unknown estimation action.', 'Неизвестное действие оценки.'), 400)
            if not engine.identifier(payload.get('opId')):
                fail(tr('An opId is required.', 'Нужен opId.'), 400)
            fingerprint = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False).encode()).hexdigest()
            receipt = key + ':' + payload['opId']
            previous = data['receipts'].get(receipt)
            if previous:
                if previous != fingerprint:
                    fail(tr(
                        'This opId was already used for a different request.',
                        'opId уже использован для другого запроса.'))
                store._flush()
                return view(data, who, store.state, key), None
            if action == 'start':
                selected_scale = payload.get('scaleId', 'points')
                if not isinstance(selected_scale, str) or selected_scale not in SCALES:
                    fail(tr('Choose Story points or T-shirt.', 'Выберите Story points или T-shirt.'), 400)
                engine.cas(data['revision'], payload.get('revision'), tr(
                    'The estimation round has changed.',
                    'Состояние оценки изменилось.'))
                if data['phase'] == 'collecting':
                    fail(tr(
                        'Reveal the estimates or cancel the current round first.',
                        'Сначала раскройте или отмените текущий раунд.'))
                if not engine.identifier(payload.get('objectId')):
                    fail(tr('The selected task ID is required.', 'Нужен ID выбранной задачи.'), 400)
                target = store.state['objects'].get(payload['objectId'])
                if not target or target['type'] not in ('sticky', 'text', 'task'):
                    fail(tr(
                        'Select an existing sticky note, text object, or task card.',
                        'Выберите существующую заметку или текст задачи.'), 400)
                engine.cas(target['version'], payload.get('objectVersion'), tr(
                    'This task has changed. Select it again.',
                    'Задача изменилась. Выберите её заново.'))
                data.update(phase='collecting', sessionId=secrets.token_hex(16), scores={}, final=None, finalTargetVersion=None, scaleId=selected_scale,
                    task=dict(id=target['id'], type=target['type'], version=target['version'], title=target.get('text', '')[:160]))
            else:
                if payload.get('sessionId') != data['sessionId']:
                    fail(tr(
                        'The round has changed. Your estimate was not carried over.',
                        'Раунд сменился. Ваша оценка не перенесена в другой раунд.'))
                if action == 'score':
                    if data['phase'] != 'collecting':
                        fail(tr(
                            'This round is closed to new estimates. Your estimate is still in this window.',
                            'Сбор уже закрыт. Ваша оценка осталась в этом окне.'))
                    if not valid_score(payload.get('value'), scale_id=data.get('scaleId', 'points')):
                        fail(tr(
                            "Choose a value on the scale or select '?'.",
                            'Выберите балл из шкалы или «?».'), 400)
                    old = data['scores'].get(key)
                    engine.cas(old['version'] if old else 0, payload.get('version'), tr(
                        'Your estimate changed in another window.',
                        'Ваша оценка изменена в другом окне.'))
                    data['scores'][key] = dict(value=payload['value'], version=(old['version'] if old else 0)+1)
                else:
                    engine.cas(data['revision'], payload.get('revision'), tr(
                        'Someone changed an estimate. Refresh the results before revealing them.',
                        'Кто-то изменил оценку. Обновите результаты перед раскрытием.'))
                    if action == 'reveal':
                        if data['phase'] != 'collecting':
                            fail(tr(
                                'You can only reveal estimates for the current round.',
                                'Раскрыть можно только текущий сбор.'))
                        data['phase'] = 'revealed'
                    elif action == 'cancel':
                        if data['phase'] not in ('collecting', 'revealed'):
                            fail(tr('This round has already closed.', 'Этот раунд уже закрыт.'))
                        data.update(phase='cancelled', scores={}, final=None)
                    else:
                        if data['phase'] != 'revealed':
                            fail(tr('Reveal the estimates first.', 'Сначала раскройте оценки.'))
                        if not target_current(data, store.state):
                            fail(tr(
                                'The original task changed or was deleted. Start a new round for the current task.',
                                'Исходная задача изменена или удалена. Начните новый раунд для текущей задачи.'))
                        if not valid_score(payload.get('value'), unknown=False, scale_id=data.get('scaleId', 'points')):
                            fail(tr(
                                "Choose a final estimate from the current scale. You cannot use '?'.",
                                'Итог должен быть значением текущей шкалы без «?».'), 400)
                        data.update(phase='finalized', final=payload['value'])
            data['revision'] += 1
            data['receipts'][receipt] = fingerprint
            if len(data['receipts']) > 20000:
                fail(tr(
                    'The limit for estimation operations has been reached.',
                    'Достигнут лимит операций оценки.'), 400)
        if action == 'finalize' and data['task']['type'] == 'task' and data.get('scaleId', 'points') == 'points':
            candidate = engine.apply_operation(store.state, dict(type='batch', actor=who['actor'],
                opId='estimate_' + data['sessionId'], changes=[dict(action='update', id=data['task']['id'],
                    version=data['task']['version'], patch=dict(taskEstimate=data['final']))]))
            data['finalTargetVersion'] = candidate['objects'][data['task']['id']]['version']
        else:
            candidate = copy.deepcopy(store.state)
            candidate['revision'] = max(candidate['revision'], candidate.get('_revisionFloor', 0)) + 1
        candidate['_privateEstimate'] = data
        engine.validate_state(candidate)
        store._flush()
        checkpoint = pack(candidate)
        write(store.backup, checkpoint)
        store.state, store.recovered = candidate, False
        store.pending = (store.path, checkpoint)
        store.changed.notify_all()
        store._flush()
        result = view(data, who, store.state, key)
        return result, cookie
