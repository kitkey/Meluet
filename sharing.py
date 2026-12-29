"""Opt-in, local capability access. Board files remain unchanged."""
import copy
import hashlib
import json
import secrets
import threading
from http.cookies import SimpleCookie
from language import tr


class AccessError(ValueError):
    status = 403
    code = 'access'


class Sharing:
    def __init__(self, path, write):
        self.path, self.write = path, write
        self.lock = threading.RLock()
        self.data = json.loads(path.read_text(encoding='utf8')) if path.exists() else {'enabled': False, 'tokens': {}}
        self.committed = copy.deepcopy(self.data)

    def save(self):
        try:
            self.write(self.path, json.dumps(self.data, ensure_ascii=False).encode('utf8'))
        except OSError:
            self.data = copy.deepcopy(self.committed)
            raise
        self.committed = copy.deepcopy(self.data)

    @staticmethod
    def key(token):
        return hashlib.sha256(token.encode('utf8')).hexdigest()

    def credential(self, headers):
        auth = headers.get('Authorization', '')
        if auth.startswith('Bearer '): return auth[7:]
        cookie = SimpleCookie()
        try: cookie.load(headers.get('Cookie', ''))
        except Exception: return ''
        return cookie['meluet_access'].value if 'meluet_access' in cookie else ''

    def identity(self, token, board=None):
        with self.lock:
            if not self.data['enabled']: return {'role': 'owner', 'local': True}
            entry = self.data['tokens'].get(self.key(token))
            if not entry or entry.get('revoked'):
                raise AccessError(tr(
                    'Access denied. Open a valid invitation from the board owner.',
                    'Доступ закрыт. Откройте действующее приглашение владельца.'))
            if entry['role'] != 'owner' and board is not None and entry['board'] != board:
                raise AccessError(tr(
                    'This invitation is for a different board.',
                    'Приглашение действует только для своей доски.'))
            return dict(entry, actor='share_' + self.key(token)[:24])

    def owner(self, token):
        who = self.identity(token)
        if who['role'] != 'owner':
            raise AccessError(tr(
                'Only the owner can manage access and the board list.',
                'Только владелец управляет доступом и списком досок.'))
        return who

    def status(self, token, board):
        with self.lock:
            who = self.identity(token, board)
            value = {'enabled': self.data['enabled'], 'role': who['role'], 'board': board,'actor':who.get('actor')}
            if who['role'] == 'owner':
                value['invitations'] = [dict(id=k, **{a:v for a,v in e.items() if a != 'actor'})
                    for k,e in self.data['tokens'].items() if e['role'] != 'owner' and e['board'] == board]
            return value

    def manage(self, token, board, payload):
        with self.lock:
            self.owner(token)
            action = payload.get('action')
            if action == 'enable' and not self.data['enabled']:
                owner = secrets.token_urlsafe(32)
                self.data = {'enabled': True, 'tokens': {self.key(owner): {'role': 'owner'}}}
                self.save()
                return {'enabled': True, 'role': 'owner', 'credential': owner}, owner
            if not self.data['enabled']:
                raise AccessError(tr('Enable secure sharing first.', 'Сначала включите безопасный обмен.'))
            if action == 'invite':
                role = payload.get('role')
                if role not in ('viewer', 'commenter', 'editor'):
                    raise ValueError(tr(
                        'Choose whether the recipient can view, comment, or edit.',
                        'Выберите право просмотра, комментариев или редактирования.'))
                secret = secrets.token_urlsafe(32)
                self.data['tokens'][self.key(secret)] = {'role': role, 'board': board, 'revoked': False}
                self.save()
                return {'token': secret, 'id': self.key(secret), 'role': role, 'board': board}, None
            if action == 'revoke':
                entry = self.data['tokens'].get(payload.get('id'))
                if not entry or entry['role'] == 'owner' or entry['board'] != board:
                    raise ValueError(tr('Invitation not found.', 'Приглашение не найдено.'))
                entry['revoked'] = True
                self.save()
                return {'revoked': True}, None
            raise ValueError(tr('Unknown sharing action.', 'Неизвестное действие доступа.'))

    def operation(self, who, op):
        if not isinstance(op, dict):
            raise ValueError(tr('The operation must be a JSON object.', 'Операция должна содержать JSON-объект.'))
        if who['role'] == 'owner':
            if not who.get('local'):return dict(op,actor=who['actor'])
            return op
        role = who['role']
        if role == 'viewer':
            raise AccessError(tr(
                'You have view-only access to this board.',
                'Режим просмотра: изменение доски запрещено.'))
        if op.get('type')=='replace':
            raise AccessError(tr(
                'Only the owner can replace the board with an import.',
                'Импорт с заменой доски доступен владельцу.'))
        if op.get('type')=='batch':
            for change in op.get('changes',[]) if isinstance(op.get('changes'),list) else []:
                if isinstance(change,dict) and (isinstance(change.get('patch'),dict) and 'thread'in change['patch'] or isinstance(change.get('object'),dict) and change['object'].get('thread')):
                    raise AccessError(tr(
                        'Use the discussion controls to edit messages.',
                        'Изменяйте переписку через действия обсуждения.'))
        if role == 'commenter':
            allowed = op.get('type') == 'comment'
            if op.get('type') == 'batch':
                changes = op.get('changes')
                allowed = isinstance(changes, list) and bool(changes) and all(
                    isinstance(c, dict) and c.get('action') == 'create' and
                    isinstance(c.get('object'), dict) and c['object'].get('type') == 'shape' and
                    c['object'].get('shape') == 'comment' for c in changes)
            if not allowed:
                raise AccessError(tr(
                    'You can start discussions and reply. Editing the board requires editor access.',
                    'Можно добавлять обсуждения и ответы. Изменять содержание доски может редактор.'))
        # A supplied actor is attribution, never an authorization credential.
        result = copy.deepcopy(op)
        result['actor'] = who['actor']
        return result


def recover_owner(data_dir):
    """Offline recovery: caller must stop its server first to avoid stale memory."""
    from pathlib import Path
    from server import atomic_write
    sharing = Sharing(Path(data_dir) / 'sharing.json', atomic_write)
    if not sharing.data['enabled']:
        raise ValueError(tr('Secure sharing is off.', 'Безопасный обмен не включён.'))
    credential = secrets.token_urlsafe(32)
    sharing.data['tokens'] = {k:v for k,v in sharing.data['tokens'].items() if v['role'] != 'owner'}
    sharing.data['tokens'][sharing.key(credential)] = {'role': 'owner'}
    sharing.save()
    return credential


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Offline owner recovery. Stop this board server before using.')
    parser.add_argument('--recover-owner', action='store_true', required=True)
    parser.add_argument('--data-dir', required=True)
    args = parser.parse_args()
    print(tr(
        'The previous owner key was revoked. Here is the new key.\n',
        'Новый ключ владельца (старый отозван):\n') + recover_owner(args.data_dir))
