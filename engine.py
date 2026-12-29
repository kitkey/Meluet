"""Pure, transactional board operations. Caller owns the persistence lock."""
from copy import deepcopy
import json
import hashlib
import math
from pathlib import Path
import re
import time

from language import tr

COLORS = {'yellow', 'pink', 'blue', 'green', 'lilac', 'orange'}
ID = re.compile(r'^[A-Za-z0-9_-]{1,128}$')
MAX_OBJECTS = 3000


class OperationError(ValueError):
    def __init__(self, message, status=400, code='invalid'):
        super().__init__(message)
        self.status = status
        self.code = code


def fail(message, conflict=False):
    raise OperationError(message, 409 if conflict else 400,
                         'conflict' if conflict else 'invalid')


def integer(value, low=0, high=10**15):
    return type(value) is int and low <= value <= high


def identifier(value):
    return isinstance(value, str) and ID.fullmatch(value) is not None


def number(value, low=-1000000, high=1000000):
    return type(value) in (float, int) and low <= value <= high and math.isfinite(value)


def title_valid(value):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= 160


def check_objects(objects, versions=True, endpoints=True):
    from board_schema import validate
    validate(objects, fail, versions=versions, endpoints=endpoints)


def check_voting(voting, objects):
    if not isinstance(voting, dict) or voting.get('phase') not in ('idle', 'open', 'closed'):
        fail(tr('Invalid voting state.', 'Некорректное голосование.'))
    if not integer(voting.get('round')) or not integer(voting.get('limit'), 1, 10):
        fail(tr('Invalid voting round or vote limit.', 'Некорректный раунд или лимит голосов.'))
    votes = voting.get('votes')
    if not isinstance(votes, dict) or len(votes) > 10000:
        fail(tr('Invalid voting results.', 'Некорректные результаты голосования.'))
    for actor, choices in votes.items():
        if not identifier(actor) or not isinstance(choices, list) or len(choices) > voting['limit']:
            fail(tr('Invalid votes for this participant.', 'Некорректные голоса участника.'))
        if any(not identifier(v) for v in choices) or len(set(choices)) != len(choices):
            fail(tr('A vote is invalid or duplicated.', 'Повторяющийся или некорректный голос.'))
        if any(v not in objects or objects[v]['type'] != 'sticky' for v in choices):
            fail(tr('A vote refers to a missing sticky note.', 'Голос относится к отсутствующему стикеру.'))


def validate_state(state):
    if not isinstance(state, dict) or not integer(state.get('revision')):
        fail(tr('Invalid board revision.', 'Некорректная версия доски.'))
    for key in ('_revisionFloor', '_roundFloor'):
        if key in state and not integer(state[key]):
            fail(tr('The saved board revision limits are corrupt.', 'Повреждён резерв версий доски.'))
    if not title_valid(state.get('title')):
        fail(tr('The board title must be between 1 and 160 characters.',
                'Название доски должно содержать от 1 до 160 символов.'))
    check_objects(state.get('objects'))
    if any(o['version'] > state['revision'] for o in state['objects'].values()):
        fail(tr('An object version is newer than the board revision.', 'Версия объекта опережает доску.'))
    check_voting(state.get('voting'), state['objects'])
    timer = state.get('timer')
    if not isinstance(timer, dict) or not integer(timer.get('version')):
        fail(tr('Invalid timer settings.', 'Некорректный таймер.'))
    if not number(timer.get('remaining'), 0, 86400) or not integer(timer.get('duration'), 1, 86400):
        fail(tr('Set the timer for up to 24 hours.', 'Длительность таймера должна быть до 24 часов.'))
    if timer.get('endAt') is not None and not number(timer['endAt'], 0, 10**15):
        fail(tr('Invalid timer end time.', 'Некорректное время завершения таймера.'))
    for key in ('_history', '_redo', '_seen', '_tombstones'):
        if key in state and not isinstance(state[key], dict):
            fail(tr('The board metadata is corrupt.', 'Повреждены служебные данные доски.'))
    if any(not isinstance(k, str) or not isinstance(v, str) for k, v in state.get('_seen', {}).items()):
        fail(tr('The operation receipts are corrupt.', 'Повреждены квитанции операций.'))
    pending = state.get('_uncertain', {})
    if not isinstance(pending, dict) or len(pending) > 10000 or any(
            not isinstance(k, str) or not isinstance(v, str) for k, v in pending.items()):
        fail(tr('The backup receipts are corrupt.', 'Повреждены квитанции резервной копии.'))
    if any(not identifier(k) or not integer(v, 1, state['revision'])
           for k, v in state.get('_tombstones', {}).items()):
        fail(tr('The version history for deleted objects is corrupt.', 'Повреждены версии удалённых объектов.'))
    for actor, history in [(a,h) for field in ('_history','_redo') for a,h in state.get(field, {}).items()]:
        if not identifier(actor) or not isinstance(history, list) or len(history) > 100:
            fail(tr("A participant's edit history is corrupt.", 'Повреждена история участника.'))
        for entry in history:
            if not isinstance(entry, dict) or not isinstance(entry.get('before'), dict) or not isinstance(entry.get('after'), dict):
                fail(tr('A history entry is corrupt.', 'Повреждена запись истории.'))
            if set(entry['before']) != set(entry['after']):
                fail(tr('The object IDs before and after a change do not match.',
                        'Повреждены границы записи истории.'))
            for snapshot in (entry['before'], entry['after']):
                for key, obj in snapshot.items():
                    if not identifier(key):
                        fail(tr('Invalid object ID in the edit history.', 'Повреждён идентификатор в истории.'))
                    if obj is None:
                        continue
                    if not isinstance(obj, dict) or obj.get('id') != key or not integer(obj.get('version'), 1, state['revision']):
                        fail(tr('An object in the edit history is corrupt.', 'Повреждён объект в истории.'))
                    check_objects({key: obj}, endpoints=False)
            deleted = entry.get('deleted', {})
            if not isinstance(deleted, dict) or any(k not in entry['after'] or entry['after'][k] is not None or not integer(v, 1, state['revision']) for k, v in deleted.items()):
                fail(tr('Invalid deletion versions in the edit history.', 'Повреждены версии удаления в истории.'))
            if any(obj is None and key not in deleted for key, obj in entry['after'].items()):
                fail(tr('A deletion version is missing from the edit history.',
                        'Отсутствует версия удаления в истории.'))
            for field in ('beforeDeleted', 'endpointDeleted'):
                guards = entry.get(field, {})
                if not isinstance(guards, dict) or any(not identifier(k) or not integer(v, 0, state['revision']) for k, v in guards.items()):
                    fail(tr('Invalid object generation checks in the edit history.',
                            'Повреждены проверки поколений в истории.'))
            if any(k not in entry['before'] or (entry['before'][k] is not None and entry['after'][k] is not None) for k in entry.get('beforeDeleted', {})):
                fail(tr('Invalid version check for a missing object.',
                        'Некорректная проверка отсутствующего объекта.'))
            if 'voteRound' in entry and not integer(entry['voteRound']):
                fail(tr('Invalid voting round in the edit history.', 'Повреждён раунд в истории.'))
            removed_votes = entry.get('removedVotes', {})
            if not isinstance(removed_votes, dict):
                fail(tr('The votes in the edit history are corrupt.', 'Повреждены голоса в истории.'))
            for voter, choices in removed_votes.items():
                if not identifier(voter) or not isinstance(choices, list) or len(choices) > 10 or any(not identifier(k) or k not in entry['before'] or entry['before'][k] is None or entry['before'][k].get('type') != 'sticky' or entry['after'][k] is not None for k in choices) or len(set(choices)) != len(choices):
                    fail(tr('The removed votes in the edit history are corrupt.',
                            'Повреждены удалённые голоса в истории.'))


def object_references(obj):
    """References whose identity must survive a history restoration."""
    if obj is None:
        return ()
    fields = ('layer', 'frame', 'mindParent')
    if obj.get('shape') == 'comment':
        fields += ('anchor',)
    return tuple(obj[field] for field in fields if obj.get(field))


def fresh_timer(version=0):
    return {'endAt': None, 'remaining': 300, 'duration': 300, 'version': version}


def initial_state():
    path = Path(__file__).with_name('demo.json')
    board = json.loads(path.read_text(encoding='utf-8-sig')) if path.exists() else {
        'title': tr('Team priorities', 'Командная приоритизация'), 'objects': {}}
    objects = deepcopy(board['objects'])
    for obj in objects.values():
        obj['version'] = 1
    state = {'revision': 1, 'title': board['title'], 'objects': objects,
             'voting': {'phase': 'idle', 'limit': 3, 'round': 0, 'votes': {}},
             'timer': fresh_timer(), '_history': {}, '_seen': {}}
    validate_state(state)
    return state


def public_state(state):
    return deepcopy({key: state[key] for key in ('revision', 'title', 'objects', 'voting', 'timer')})


def cas(actual, expected, message=None):
    if not integer(expected) or actual != expected:
        if message is None:
            message = tr('Another participant changed this object. Refresh the board and try again.',
                         'Объект изменён другим участником. Обновите доску и повторите.')
        fail(message, True)


def voted(state, key):
    return any(key in choices for choices in state['voting']['votes'].values())


def clean_votes(state):
    objects = state['objects']
    for actor, choices in state['voting']['votes'].items():
        state['voting']['votes'][actor] = [v for v in choices if v in objects and objects[v]['type'] == 'sticky']


def batch(state, op, actor, revision):
    if 'revision' in op:
        cas(state['revision'], op['revision'],
            tr('The board changed after the preview. Open the import dialog again.',
               'Доска изменилась после предпросмотра. Откройте импорт заново.'))
    changes = op.get('changes')
    if not isinstance(changes, list) or not 1 <= len(changes) <= 1000:
        fail(tr('A batch must contain 1 to 1,000 changes.', 'Пакет должен содержать от 1 до 1000 изменений.'))
    objects = state['objects']
    before = deepcopy(objects)
    tombstones_before = deepcopy(state.get('_tombstones', {}))
    votes_before = deepcopy(state['voting']['votes'])
    touched = set()
    for change in changes:
        if not isinstance(change, dict):
            fail(tr('Invalid change.', 'Некорректное изменение.'))
        action = change.get('action')
        if action == 'create':
            obj = deepcopy(change.get('object'))
            if not isinstance(obj, dict) or not identifier(obj.get('id')):
                fail(tr('Provide a valid ID for the new object.', 'Нужен корректный идентификатор нового объекта.'))
            key = obj['id']
            if key in objects or key in touched:
                fail(tr('An object with this ID already exists.',
                        'Объект с таким идентификатором уже существует.'), True)
            obj['version'] = revision
            if obj.get('type') not in ('edge', 'layer'):
                obj.setdefault('color', 'yellow')
            objects[key] = obj
        elif action in ('update', 'delete'):
            key = change.get('id')
            if not identifier(key) or key not in objects:
                fail(tr('This object is missing or has already been deleted.',
                        'Объект уже удалён или не существует.'), True)
            if key in touched:
                fail(tr('You can only change each object once per batch.',
                        'В одном пакете объект можно изменять только один раз.'))
            cas(objects[key]['version'], change.get('version'))
            layer = before.get(before.get(key, {}).get('layer'), {})
            if layer.get('locked'):
                fail(tr('The layer is locked. Unlock it in a separate step first.',
                        'Слой заблокирован. Сначала разблокируйте слой отдельным действием.'), True)
            if action == 'update':
                patch = change.get('patch')
                from board_schema import mutable_fields
                allowed = mutable_fields(objects[key]['type'])
                if not isinstance(patch, dict) or not patch or set(patch) - allowed:
                    fail(tr('Invalid fields in the object update.', 'Некорректные поля изменения объекта.'))
                if objects[key].get('locked', False) and patch != {'locked': False}:
                    fail(tr('Unlock this object first.', 'Сначала снимите блокировку объекта.'), True)
                if (objects[key]['type']=='table' and 'tableGroup' in patch and 'tableGroups' not in patch
                        and 'text' not in patch and patch['tableGroup']!=objects[key].get('tableGroup',0)):
                    objects[key].pop('tableGroups',None)
                if 'type' in patch:
                    if objects[key]['type']!='sticky' or patch['type']!='task':
                        fail(tr('You can only convert a sticky note to a task.',
                                'Разрешено только преобразование стикера в задачу.'))
                    if voted(state,key):
                        fail(tr('Remove all votes from the sticky note before converting it.',
                                'Перед преобразованием снимите голоса со стикера.'),True)
                objects[key].update(deepcopy(patch))
                objects[key]['version'] = revision
            else:
                if objects[key].get('locked', False):
                    fail(tr('Unlock this object first.', 'Сначала снимите блокировку объекта.'), True)
                if state['voting']['phase'] == 'open' and voted(state, key):
                    fail(tr('Wait until voting ends to delete a sticky note with votes.',
                            'До окончания голосования нельзя удалить стикер с голосами.'), True)
                del objects[key]
        else:
            fail(tr('Unknown action in this batch.', 'Неизвестное действие в пакете.'))
        if action != "delete" and objects[key].get("tableMetric") is not None:
            from project_metrics import recalculate
            recalculate(objects[key], fail)
        touched.add(key)
    # Layer deletion moves its contents to the default layer in the same transaction.
    # A locked member cannot silently be moved by deleting its layer.
    for key, obj in objects.items():
        layer_id = obj.get('layer')
        if layer_id and layer_id not in objects and before.get(layer_id,{}).get('type') == 'layer':
            if obj.get('locked'):
                fail(tr('Unlock the objects on this layer before deleting it.',
                        'Сначала разблокируйте объекты удаляемого слоя.'), True)
            obj['layer'] = ''
            obj['version'] = revision
        target = objects.get(obj.get('layer'),{})
        if key in touched and obj.get('layer') != before.get(key,{}).get('layer') and target.get('locked'):
            fail(tr('You cannot move an object to a locked layer.',
                    'Нельзя перенести объект в заблокированный слой.'), True)
        parent=obj.get('mindParent')
        if parent and parent not in objects and before.get(parent):
            obj['mindParent']=before[parent].get('mindParent','')
            obj['version']=revision
        if key in touched and obj.get('mindParent') != before.get(key,{}).get('mindParent'):
            for parent_id in (obj.get('mindParent'),before.get(key,{}).get('mindParent')):
                parent_obj=before.get(parent_id,{})
                if parent_obj.get('locked') or before.get(parent_obj.get('layer'),{}).get('locked'):
                    fail(tr('Unlock the parent node and its layer first.',
                            'Сначала разблокируйте родительский узел карты и его слой.'),True)
    from frame_ops import follow_frames
    frame_moved=follow_frames(objects,before,touched,revision,fail)
    # Discussion pins retain their offset when their anchor moves. Include derived
    # moves/detachments in the same history entry and in guarded collaborative undo.
    for key, obj in objects.items():
        anchor = obj.get('anchor') if obj.get('shape') == 'comment' else None
        if not anchor or key in touched or key in frame_moved:
            continue
        old_anchor = before.get(anchor)
        new_anchor = objects.get(anchor)
        if old_anchor and not new_anchor:
            obj['anchor'] = ''
            obj['version'] = revision
        elif old_anchor and new_anchor:
            dx = new_anchor.get('x',0)-old_anchor.get('x',0)
            dy = new_anchor.get('y',0)-old_anchor.get('y',0)
            if dx or dy:
                obj['x'] += dx
                obj['y'] += dy
                obj['version'] = revision
    # Edges removed with their endpoints are part of the same undo transaction.
    for key, obj in list(objects.items()):
        if obj.get('type') == 'edge' and (not identifier(obj.get('from')) or not identifier(obj.get('to'))):
            fail(tr('Both ends of the connector need an object ID.', 'У связи должны быть идентификаторы концов.'))
        if obj.get('type') == 'edge' and (obj.get('from') not in objects or obj.get('to') not in objects):
            if key not in before or key in touched:
                fail(tr('The connector refers to a missing object.', 'Связь ссылается на отсутствующий объект.'))
            if obj.get('locked', False):
                fail(tr('Unlock the connector before deleting this object.',
                        'Удаление затронет заблокированную связь. Сначала снимите блокировку.'), True)
            del objects[key]
    check_objects(objects)
    clean_votes(state)
    affected = set(before) | set(objects)
    # A replay in another process must produce the same history key order.
    affected = sorted(key for key in affected if before.get(key) != objects.get(key))
    tombstones = state.setdefault('_tombstones', {})
    for key in affected:
        if key not in objects:
            tombstones[key] = revision
    entry = {'before': {k: before.get(k) for k in affected},
             'after': {k: deepcopy(objects.get(k)) for k in affected},
             'deleted': {k: tombstones[k] for k in affected if k not in objects},
             'beforeDeleted': {k: tombstones_before.get(k, 0) for k in affected if k not in before or k not in objects},
             'endpointDeleted': {endpoint: tombstones_before.get(endpoint, 0)
                                 for k in affected if before.get(k, {}).get('type') == 'edge'
                                 for endpoint in (before[k]['from'], before[k]['to']) if endpoint not in affected},
             'voteRound': state['voting']['round'],
             'removedVotes': {voter: [k for k in choices if k not in objects]
                              for voter, choices in votes_before.items() if any(k not in objects for k in choices)}}
    state.setdefault('_redo', {}).pop(actor, None)
    history = state.setdefault('_history', {}).setdefault(actor, [])
    history.append(entry)
    del history[:-100]


def undo(state, actor, revision, source='_history', destination='_redo', *, check_references=True):
    history = state.setdefault(source, {}).get(actor, [])
    if not history:
        fail(tr('There are no changes to undo.', 'Нет ваших действий для отмены.'), True)
    entry = history[-1]
    objects = state['objects']
    original_objects = deepcopy(objects)
    original_tombstones = deepcopy(state.get('_tombstones', {}))
    original_votes = deepcopy(state['voting']['votes'])
    for key, after in entry['after'].items():
        if objects.get(key) != after:
            fail(tr('Undoing this action would overwrite later changes. The board is unchanged.',
                    'Отмена затронет более поздние изменения. Действие сохранено.'), True)
        if after is None and state.get('_tombstones', {}).get(key) != entry.get('deleted', {}).get(key):
            fail(tr('The object changed after deletion. You cannot undo this action.',
                    'После удаления объект уже менялся. Отмена недоступна.'), True)
    removing = {key for key, obj in entry['before'].items() if obj is None}
    if any(voted(state, key) for key in removing) and (source != '_redo' or state['voting']['phase'] == 'open'):
        fail(tr('You cannot undo the creation of a sticky note that has votes.',
                'Нельзя отменить создание стикера с голосами.'), True)
    for key, obj in objects.items():
        if obj.get('shape') == 'comment' and obj.get('anchor') in removing and key not in entry['after']:
            fail(tr('You cannot undo the creation of an object that now has a discussion.',
                    'Нельзя отменить создание объекта с новым обсуждением.'), True)
        if obj.get('frame') in removing and key not in entry['after']:
            fail(tr('You cannot undo the creation of a frame that now has content.',
                    'Нельзя отменить создание кадра с новым содержимым.'), True)
        if obj.get('layer') in removing and key not in entry['after']:
            fail(tr('You cannot undo the creation of a layer that now contains objects.',
                    'Нельзя отменить создание слоя с новыми объектами.'), True)
        if obj.get('mindParent') in removing and key not in entry['after']:
            fail(tr('You cannot undo the creation of a node that now has children.',
                    'Нельзя отменить создание узла с новыми дочерними узлами.'),True)
        if obj['type'] == 'edge' and key not in entry['after'] and (
                obj['from'] in removing or obj['to'] in removing):
            fail(tr('You cannot undo the creation of an object that now has a connector.',
                    'Нельзя отменить создание объекта с новой связью.'), True)
    # Restoring a link must not attach it to a new incarnation of its endpoint.
    # Movement changes object.version, but never its deletion stamp.
    for obj in entry['before'].values():
        if obj is None or obj['type'] != 'edge':
            continue
        for endpoint in (obj['from'], obj['to']):
            if endpoint in entry['before']:
                if entry['before'][endpoint] is None:
                    fail(tr('Cannot restore the connector because an endpoint is missing.',
                            'Конец восстанавливаемой связи отсутствует.'), True)
                continue
            if endpoint not in objects or objects[endpoint]['type'] == 'edge':
                fail(tr('Cannot restore the connector because an endpoint was deleted.',
                        'Конец восстанавливаемой связи удалён.'), True)
            actual = state.get('_tombstones', {}).get(endpoint, 0)
            guards = entry.get('endpointDeleted', {})
            if endpoint in guards:
                changed = actual != guards[endpoint]
            else:
                # Legacy history has no explicit endpoint guard. A deletion
                # newer than the link snapshot cannot belong to that link.
                changed = actual > obj['version']
            if changed:
                fail(tr('Cannot restore the connector because an endpoint was recreated.',
                        'Конец восстанавливаемой связи был создан заново.'), True)
    # Membership and discussion anchors need the same incarnation guard as edges.
    # A moved parent is valid; deleting/recreating the same id is a different parent.
    for obj in entry['before'].values() if check_references else ():
        for target in object_references(obj):
            if target in entry['before']:
                if entry['before'][target] is None:
                    fail(tr('The saved change is missing a linked object.',
                            'Объект привязки отсутствует в восстанавливаемом действии.'), True)
                continue
            if target not in objects:
                fail(tr('A linked object was deleted. You cannot undo this action.',
                        'Объект привязки удалён. Отмена недоступна.'), True)
            actual = state.get('_tombstones', {}).get(target, 0)
            # Deleting a referenced parent also detaches/reversions every live
            # member. A later deletion stamp therefore cannot belong to this
            # saved attachment. No history-format change is needed on disk.
            if actual > obj['version']:
                fail(tr('A linked object was recreated. You cannot undo this action.',
                        'Объект привязки был создан заново. Отмена недоступна.'), True)
    for key, obj in entry['before'].items():
        if obj is None:
            objects.pop(key, None)
            state.setdefault('_tombstones', {})[key] = revision
        else:
            objects[key] = deepcopy(obj)
            objects[key]['version'] = revision
            # Undo of a deletion revives that incarnation, not a new one.
            if entry['after'][key] is None and key in entry.get('beforeDeleted', {}):
                stamp = entry['beforeDeleted'][key]
                if stamp:
                    state['_tombstones'][key] = stamp
                else:
                    state['_tombstones'].pop(key, None)
    check_objects(objects)
    clean_votes(state)
    if entry.get('voteRound') == state['voting']['round']:
        for voter, choices in entry.get('removedVotes', {}).items():
            current = state['voting']['votes'].setdefault(voter, [])
            for key in choices:
                if key not in current:
                    current.append(key)
    history.pop()
    # Earlier own entries remain undoable after a successful sequential undo.
    pending = set(entry['before'])
    for previous in reversed(history):
        matched = set(previous['after']) & pending
        for key in matched:
            if previous['after'][key] == entry['before'][key] and key in objects:
                previous['after'][key] = deepcopy(objects[key])
            elif (previous['after'][key] is None and entry['before'][key] is None
                  and key in entry.get('beforeDeleted', {})
                  and previous.get('deleted', {}).get(key) == entry['beforeDeleted'][key]):
                previous.setdefault('deleted', {})[key] = revision
        pending -= matched
        if not pending:
            break

    # The inverse transaction guards a redo by the exact restored versions and
    # deletion generations. It uses the same restoration logic as undo.
    affected = sorted(entry['before'])
    tombstones = state.get('_tombstones', {})
    inverse = {
        'before': {k: original_objects.get(k) for k in affected},
        'after': {k: deepcopy(objects.get(k)) for k in affected},
        'deleted': {k: tombstones[k] for k in affected if k not in objects},
        'beforeDeleted': {k: original_tombstones.get(k, 0) for k in affected if k not in original_objects or k not in objects},
        'endpointDeleted': {endpoint: original_tombstones.get(endpoint, 0)
                            for k in affected if (original_objects.get(k) or {}).get('type') == 'edge'
                            for endpoint in (original_objects[k]['from'], original_objects[k]['to']) if endpoint not in affected},
        'voteRound': state['voting']['round'],
        'removedVotes': {voter: [k for k in choices if k not in objects]
                         for voter, choices in original_votes.items() if any(k not in objects for k in choices)},
    }
    target = state.setdefault(destination, {}).setdefault(actor, [])
    target.append(inverse)
    del target[:-100]


def apply_operation(state, op, *, now_ms=None, check_history_references=True):
    validate_state(state)
    if not isinstance(op, dict) or not identifier(op.get('actor')) or not identifier(op.get('opId')):
        fail(tr('Provide both a participant ID and an operation ID.', 'Нужны идентификаторы участника и операции.'))
    actor = op['actor']
    try:
        fingerprint = json.dumps(op, sort_keys=True, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError, RecursionError):
        fail(tr('The operation must contain valid JSON.', 'Операция должна содержать корректные JSON-данные.'))
    token = actor + ':' + op['opId']
    previous = state.get('_seen', {}).get(token)
    if previous is not None:
        if previous == '!':
            fail(tr('The board changed after recovery. Check the result before trying again.',
                    'После восстановления доска изменилась. Проверьте результат перед повтором.'), True)
        if previous != fingerprint:
            fail(tr('Another action already uses this operation ID.',
                    'Идентификатор операции уже использован для другого действия.'), True)
        return deepcopy(state)
    # A backup does not prove whether the last attempted write committed.
    # An exact retry is safe on that snapshot. Once another write branches
    # from it, even an identical undo could target a different history entry.
    pending = state.get('_uncertain', {})
    if token in pending and pending[token] != fingerprint:
        fail(tr('The recovered operation has the same ID but different data.',
                'После восстановления получены другие данные с тем же номером операции.'), True)
    result = deepcopy(state)
    for lost in result.pop('_uncertain', {}):
        if lost != token:
            result.setdefault('_seen', {})[lost] = '!'
    revision = max(state['revision'], state.get('_revisionFloor', 0)) + 1
    typ = op.get('type')
    if typ == 'batch':
        batch(result, op, actor, revision)
    elif typ == 'comment':
        key=op.get('id');obj=result['objects'].get(key) if identifier(key) else None
        if not obj or obj.get('shape')!='comment' or obj.get('type')!='shape':
            fail(tr('This discussion is missing or has already been deleted.',
                    'Обсуждение уже удалено или не существует.'),True)
        cas(obj['version'],op.get('version'),
            tr('The discussion changed. Read the new messages and try again.',
               'Обсуждение изменилось. Прочитайте новые сообщения и повторите.'))
        action=op.get('action')
        if action=='edit':
            if set(op)-{'actor','opId','type','id','version','action','messageId','text'}:
                fail(tr('You can only edit the message text.', 'Разрешено изменять только текст сообщения.'))
            if obj.get('resolved'):
                fail(tr('Reopen the discussion first.', 'Сначала откройте обсуждение снова.'),True)
            message_id=op.get('messageId');text=op.get('text')
            if not identifier(message_id):
                fail(tr('Provide a message ID.', 'Укажите идентификатор сообщения.'))
            if not isinstance(text,str) or not text.strip() or len(text)>2000:
                fail(tr('Messages must be between 1 and 2,000 characters.', 'Сообщение: 1–2000 символов.'))
            thread=deepcopy(obj.get('thread',[]));message=next((m for m in thread if m['id']==message_id),None)
            if not message:
                fail(tr('This message is missing or has already been deleted.',
                        'Сообщение удалено или не существует.'),True)
            if message['actor']!=actor:
                raise OperationError(
                    tr('You can only edit your own messages.',
                       'Можно редактировать только свои сообщения.'),403,'access')
            old_text=message['text'];message['text']=text.strip();message['editedAt']=max(int(time.time()*1000) if now_ms is None else now_ms,message['time'],message.get('editedAt',0))
            patch={'thread':thread}
            if thread[0]['id']==message_id and obj.get('text')==old_text[:160]:patch['text']=text.strip()[:160]
        elif action=='reply':
            if obj.get('resolved'):
                fail(tr('Reopen the discussion first.', 'Сначала откройте обсуждение снова.'),True)
            text=op.get('text');author=op.get('author')
            if not isinstance(text,str) or not text.strip() or len(text)>2000:
                fail(tr('Messages must be between 1 and 2,000 characters.', 'Сообщение: 1–2000 символов.'))
            if not isinstance(author,str) or not author.strip() or len(author)>40:
                fail(tr('Author names must be between 1 and 40 characters.', 'Имя автора: 1–40 символов.'))
            if len(obj.get('thread',[]))>=100:
                fail(tr('This discussion already has 100 messages. Start a new discussion.',
                        'В обсуждении уже 100 сообщений. Создайте новое.'))
            now=int(time.time()*1000) if now_ms is None else now_ms
            message_id=hashlib.sha256((actor+':'+op['opId']).encode('utf8')).hexdigest()
            patch={'thread':obj.get('thread',[])+[{'id':message_id,'actor':actor,'author':author.strip(),'text':text.strip(),'time':now}]}
            if not obj.get('text'):patch['text']=text.strip()[:160]
        elif action in ('resolve','reopen'):
            patch={'resolved':action=='resolve'}
        else:fail(tr('Unknown discussion action.', 'Неизвестное действие обсуждения.'))
        batch(result,{'changes':[{'action':'update','id':key,'version':obj['version'],'patch':patch}]},actor,revision)
    elif typ == 'undo':
        undo(result, actor, revision, check_references=check_history_references)
    elif typ == 'redo':
        undo(result, actor, revision, source='_redo', destination='_history',
             check_references=check_history_references)
    elif typ == 'rename':
        cas(state['revision'], op.get('revision'),
            tr('The board changed. Try renaming it again.',
               'Доска изменилась. Повторите переименование.'),)
        if not title_valid(op.get('title')):
            fail(tr('The board title must be between 1 and 160 characters.',
                    'Название доски должно содержать от 1 до 160 символов.'))
        result['title'] = op['title'].strip()
    elif typ in ('startVote', 'endVote', 'vote'):
        voting = result['voting']
        cas(voting['round'], op.get('round'),
            tr('The voting round has changed.',
               'Раунд голосования уже изменился.'))
        if typ == 'startVote':
            if voting['phase'] == 'open':
                fail(tr('End the current voting round first.', 'Сначала завершите текущее голосование.'), True)
            if not integer(op.get('limit'), 1, 10):
                fail(tr('Set the vote limit between 1 and 10.', 'Лимит голосов должен быть от 1 до 10.'))
            voting.update(phase='open', limit=op['limit'],
                          round=max(voting['round'], state.get('_roundFloor', 0)) + 1, votes={})
        elif typ == 'endVote':
            if voting['phase'] != 'open':
                fail(tr('Voting has already ended.', 'Голосование уже завершено.'), True)
            voting['phase'] = 'closed'
        else:
            if voting['phase'] != 'open':
                fail(tr('Voting is closed.', 'Голосование сейчас закрыто.'), True)
            key = op.get('id')
            if not identifier(key) or key not in result['objects'] or result['objects'][key]['type'] != 'sticky':
                fail(tr('You can only vote for a sticky note on the board.',
                        'Голосовать можно только за существующий стикер.'))
            choices = voting['votes'].setdefault(actor, [])
            if key in choices:
                choices.remove(key)
            elif len(choices) < voting['limit']:
                choices.append(key)
            else:
                fail(tr('You have used all your votes. Remove a vote from another sticky note.',
                        'Все ваши голоса использованы. Снимите голос с другого стикера.'), True)
    elif typ == 'timer':
        timer = result['timer']
        cas(timer['version'], op.get('version'),
            tr('Another participant changed the timer.',
               'Таймер уже изменён другим участником.'))
        action = op.get('action')
        seconds = op.get('seconds')
        if seconds is not None and not integer(seconds, 1, 86400):
            fail(tr('Set a duration between 1 and 86,400 seconds.', 'Укажите длительность от 1 до 86400 секунд.'))
        now = int(time.time() * 1000) if now_ms is None else now_ms
        if action == 'pause':
            if timer['endAt'] is not None:
                timer['remaining'] = max(0, (timer['endAt'] - now) / 1000)
            timer['endAt'] = None
        elif action == 'reset':
            timer['duration'] = seconds if seconds is not None else timer['duration']
            timer.update(endAt=None, remaining=timer['duration'])
        elif action == 'start':
            if seconds is not None:
                timer.update(duration=seconds, remaining=seconds)
            elif timer['endAt'] is not None:
                fail(tr('The timer is already running.', 'Таймер уже запущен.'), True)
            if timer['remaining'] <= 0:
                timer['remaining'] = timer['duration']
            timer['endAt'] = now + round(timer['remaining'] * 1000)
        else:
            fail(tr('Unknown timer action.', 'Неизвестное действие таймера.'))
        timer['version'] = revision
    elif typ == 'replace':
        cas(state['revision'], op.get('revision'),
            tr('The board changed. Refresh it before replacing it.',
               'Доска изменилась. Сначала обновите её перед заменой.'))
        board = op.get('board')
        if not isinstance(board, dict) or not title_valid(board.get('title')):
            fail(tr('Invalid board file.', 'Некорректный файл доски.'))
        objects = deepcopy(board.get('objects'))
        check_objects(objects, versions=False)
        for obj in objects.values():
            obj['version'] = revision
        voting = deepcopy(board.get('voting', {'phase': 'idle', 'limit': 3, 'round': 0, 'votes': {}}))
        check_voting(voting, objects)
        if voting['phase'] == 'open':
            voting['phase'] = 'closed'
        voting['round'] = max(state['voting']['round'], state.get('_roundFloor', 0)) + 1
        result.update(title=board['title'].strip(), objects=objects, voting=voting,
                      timer=fresh_timer(revision), _history={}, _redo={}, _tombstones={})
    else:
        fail(tr('Unknown board command.', 'Неизвестная команда доски.'))
    result['revision'] = revision
    result.setdefault('_seen', {})[token] = fingerprint
    # Persist duplicate receipts, bounded independently from undo history.
    while len(result['_seen']) > 10000:
        del result['_seen'][next(iter(result['_seen']))]
    validate_state(result)
    return result
