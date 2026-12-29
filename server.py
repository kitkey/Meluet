"""Local-only whiteboard HTTP transport and durable state storage (stdlib only)."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from pathlib import Path
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from urllib.request import build_opener, ProxyHandler
import webbrowser
from language import localized_request, tr
from sharing import Sharing, AccessError
from versions import Versions
import private_ideas
import estimate

ROOT = Path(__file__).resolve().parent
DEFAULT_PORT = 18776
APP = "whiteboard_2612"
MAX_BODY = 4 * 1024 * 1024
STATIC = {"/": ("index.html", "text/html; charset=utf-8"),
          "/index.html": ("index.html", "text/html; charset=utf-8"),
          "/app.js": ("app.js", "text/javascript; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8"),
          "/styles.css": ("styles.css", "text/css; charset=utf-8")}

for module in ("notebook.js", "extramedia.js", "wireframes.js", "wireframes-model.js", "taskpeople.js", "materials.js", "materialui.js", "projectmatrix.js", "projects.js", "projectdata.js", "taskcard.js", "taskdata.js", "estimate.js", "stories-model.js", "stories.js", "access.js", "presentview.js", "framebounds.js", "boxports.js", "recovery.js", "routing.js", "sync.js", "canvas.js", "session.js", "exchange.js", "icons.js", "table.js", "meetbot.js", "shapes.js", "studio.js", "media.js", "layers.js", "tableops.js", "sharing.js", "mindtree.js", "frames.js", "livepresent.js", "versions.js", "timeline.js", "tabletypes.js", "privateideas.js"):
    STATIC["/" + module] = (module, "text/javascript; charset=utf-8")
for stylesheet in ("notebook.css", "wireframes.css", "materials.css", "stories.css", "projects.css", "estimate.css", "canvas.css", "session.css", "exchange.css", "shapes.css", "studio.css", "media.css", "layers.css", "tableops.css", "sharing.css", "livepresent.css", "privateideas.css"):
    STATIC["/" + stylesheet] = (stylesheet, "text/css; charset=utf-8")
STATIC["/favicon.svg"] = ("favicon.svg", "image/svg+xml")
STATIC["/tabler.json"] = ("tabler.json", "application/json; charset=utf-8")
STATIC["/presets.json"] = ("presets.json", "application/json; charset=utf-8")
STATIC["/presets.ru.json"] = ("presets.ru.json", "application/json; charset=utf-8")
for module in ("i18n.js", "mind.js", "present.js"):
    STATIC["/" + module] = (module, "text/javascript; charset=utf-8")
STATIC['/pdfexport.js'] = ('pdfexport.js', 'text/javascript; charset=utf-8')
STATIC['/clipboard.js'] = ('clipboard.js', 'text/javascript; charset=utf-8')
STATIC["/Tabler.LICENSE.txt"] = ("Tabler.LICENSE.txt", "text/plain; charset=utf-8")
STATIC['/taskcard.css'] = ('taskcard.css', 'text/css; charset=utf-8')


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def atomic_write(path, data):
    """Publish a complete file, leaving the old target intact on failure."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            if stream.write(data) != len(data):
                raise OSError('Incomplete board write')
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.replace(name, path)
        except OSError:
            # An ambiguous return after a completed rename must not be
            # reported as a rejected operation and then applied on restart.
            if os.path.exists(name) or path.read_bytes() != data:
                raise
    finally:
        if os.path.exists(name):
            os.unlink(name)


class PendingWrite(OSError):
    """The journal committed but the secondary snapshot needs a retry."""


class StoreBusy(Exception):
    """No mutation started; retry the same receipt after the active write."""


def digest(value):
    # Object order matters: _seen evicts the oldest receipt first.
    return hashlib.sha256(encode(value)).hexdigest()


def pack(state, redo=None):
    value = {"format": "board-2", "state": state, "redo": redo}
    value["sha256"] = digest(value)
    return encode(value)


def unique_pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("Duplicate JSON field")
        result[key] = value
    return result


class Store:
    def __init__(self, path):
        import engine
        self.engine = engine
        self.path = Path(path)
        self.backup = self.path.with_suffix(".backup.json")
        self.changed = threading.Condition()
        self.instance = str(uuid.uuid4())
        self.peers = {}
        self.recovered = False
        self.pending = None
        self.state = self.load()

    def _read(self, path):
        value = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_pairs)
        if not isinstance(value, dict):
            raise ValueError("Expected board envelope")
        state = value["state"]
        if set(value) <= {"state", "highWater"}:
            # Import v1 without replaying an unconfirmed command. Only v1
            # fallback needs the reservation from the previous release.
            self.engine.validate_state(state)
            reserve = value.get("highWater")
            if reserve is not None and (not isinstance(reserve, dict) or any(
                    not self.engine.integer(reserve.get(k)) for k in ("revision", "round"))):
                raise ValueError("Invalid v1 recovery reserve")
            if path == self.backup:
                reserve = reserve or {"revision": state["revision"] + 1,
                                      "round": state["voting"]["round"] + 1}
                state["_revisionFloor"] = max(state["revision"], reserve["revision"],
                                              state.get("_revisionFloor", 0))
                state["_roundFloor"] = max(state["voting"]["round"], reserve["round"],
                                           state.get("_roundFloor", 0))
                self.engine.validate_state(state)
            return state, False
        checksum = value.pop("sha256")
        if (set(value) != {"state", "format", "redo"} or value["format"] != "board-2"
                or digest(value) != checksum):
            raise ValueError("Bad board checksum or format")
        self.engine.validate_state(state)
        redo = value["redo"]
        if redo is not None:
            if (path != self.backup or not isinstance(redo, dict)
                    or set(redo) != {"command", "timeMs", "result"}
                    or not self.engine.integer(redo["timeMs"])):
                raise ValueError("Invalid journal metadata")
            # Rebuild from the exact base, never from an already advanced main.
            try:
                after = self.engine.apply_operation(state, redo["command"], now_ms=redo["timeMs"])
            except self.engine.OperationError:
                if not isinstance(redo["command"], dict) or redo["command"].get('type') not in ('undo', 'redo'):
                    raise
                # Older releases could accept a history attachment to a recreated
                # parent. Recover that already committed result only when its
                # exact stored digest matches; live operations keep the new guard.
                after = self.engine.apply_operation(state, redo["command"], now_ms=redo["timeMs"],
                                                    check_history_references=False)
            if after["revision"] <= state["revision"] or digest(after) != redo["result"]:
                raise ValueError("Journal result does not match")
            state = after
        return state, True

    def load(self):
        valid, errors = {}, []
        for path in (self.path, self.backup):
            try:
                valid[path] = self._read(path)
            except FileNotFoundError:
                continue
            except (ValueError, KeyError, TypeError, RecursionError, OverflowError) as exc:
                errors.append(f"{path.name}: {exc}")
        if not valid:
            if errors:
                raise RuntimeError("Cannot load saved board; originals preserved. " + "; ".join(errors))
            return self.engine.initial_state()
        # With v1 data the main file is authoritative. The v2 journal may be
        # newer if publication of main was interrupted.
        main = valid.get(self.path)
        backup = valid.get(self.backup)
        if main and backup and main[1] and backup[1]:
            if main[0]["revision"] == backup[0]["revision"] and digest(main[0]) != digest(backup[0]):
                raise RuntimeError("Conflicting board copies at the same revision")
        source = self.path if main else self.backup
        if main and backup and backup[1] and backup[0]["revision"] > main[0]["revision"]:
            source = self.backup
        state, checksummed = valid[source]
        self.recovered = source == self.backup
        if checksummed:
            other = self.path if self.recovered else self.backup
            peer = valid.get(other)
            if not peer or not peer[1] or peer[0]["revision"] != state["revision"]:
                # Healing a missing journal writes a full checkpoint, not a
                # guessed command. The first subsequent edit restores redo.
                self.pending = (other, pack(state))
                try:
                    self._flush()
                except PendingWrite:
                    pass  # Readable, but no successful POST until repaired.
        return state

    def _flush(self):
        if self.pending is not None:
            try:
                atomic_write(*self.pending)
            except OSError as exc:
                raise PendingWrite("Committed journal needs a second copy") from exc
            self.pending = None

    def snapshot(self):
        return {"state": self.engine.public_state(self.state), "now": int(time.time() * 1000),
                "instance": self.instance, "recovered": self.recovered}

    def get(self, since=None, wait=0):
        with self.changed:
            if since is not None and since == self.state["revision"]:
                self.changed.wait_for(lambda: self.state["revision"] != since, timeout=wait)
            return self.snapshot()

    def apply(self, operation, *, wait=None):
        # Bound HTTP queue time without interrupting an active durable commit.
        acquired = self.changed.acquire() if wait is None else self.changed.acquire(timeout=wait)
        if not acquired:
            raise StoreBusy('Another durable write is in progress')
        try:
            self._flush()
            now_ms = int(time.time() * 1000)
            candidate = self.engine.apply_operation(self.state, operation, now_ms=now_ms)
            applied = candidate != self.state
            if applied:
                # Prepare both envelopes before the commit point. One record
                # replaces the previous journal; no append or log compaction.
                redo = {"command": operation, "timeMs": now_ms, "result": digest(candidate)}
                journal = pack(self.state, redo)
                snapshot = pack(candidate)
                atomic_write(self.backup, journal)
                self.state = candidate
                self.recovered = False
                self.pending = (self.path, snapshot)
                self.changed.notify_all()
                self._flush()
            result = self.snapshot()
            # A duplicate receipt returns today's snapshot, not its original
            # commit. The client must never infer an own commit from that state.
            result['operation'] = {'actor': operation['actor'], 'opId': operation['opId'], 'applied': applied}
            return result
        finally:
            self.changed.release()

    def presence(self, payload):
        import re
        actor, name, color = (payload.get(k) for k in ("actor", "name", "color"))
        x, y = payload.get("x"), payload.get("y")
        if not isinstance(actor, str) or not 1 <= len(actor) <= 100:
            raise ValueError(tr('Invalid participant', 'Некорректный участник'))
        if not isinstance(name, str) or len(name) > 60 or not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ValueError(tr('Invalid participant details', 'Некорректные данные участника'))
        if not ((x is None and y is None) or (type(x) in (float, int) and type(y) in (float, int) and abs(x) <= 10000000 and abs(y) <= 10000000)):
            raise ValueError(tr('Invalid coordinates', 'Некорректные координаты'))
        presentation = payload.get('presentation')
        if presentation is not None:
            if (not isinstance(presentation, dict) or set(presentation) != {'active','frameId','sequence'} or
                    type(presentation['active']) is not bool or not isinstance(presentation['frameId'], str) or
                    type(presentation['sequence']) is not int or not 0 <= presentation['sequence'] <= 10**15):
                raise ValueError(tr('Invalid presentation settings.', 'Некорректный показ.'))
            frame = self.state['objects'].get(presentation['frameId'])
            if presentation['frameId'] and (not frame or frame.get('shape') != 'frame'):
                raise ValueError(tr('Presentation frame not found.', 'Кадр показа не найден.'))
        with self.changed:
            now = time.monotonic()
            self.peers = {k: v for k, v in self.peers.items() if now - v[0] < 6}
            if len(self.peers) >= 100 and actor not in self.peers:
                raise ValueError(tr('Too many participants', 'Слишком много участников'))
            self.peers[actor] = (now, dict(actor=actor, name=name, color=color, x=x, y=y))
            if presentation is not None: self.peers[actor][1]['presentation'] = dict(presentation)
            return {"peers": [v[1] for v in self.peers.values()]}



class CatalogError(ValueError):
    def __init__(self,message,status=400):super().__init__(message);self.status=status;self.code='board'


class BoardCatalog:
    """Default storage is untouched. Each named board has its own durable Store."""
    def __init__(self,default):
        self.default=default;self.root=default.path.parent/'boards';self.lock=threading.RLock();self.loaded={}

    def ids(self):
        if not self.root.exists():return []
        return sorted({p.name.split('.')[0] for p in self.root.iterdir()
                       if re.fullmatch(r'[a-f0-9]{32}(?:\.backup)?\.json',p.name)})

    def get(self,key='default'):
        if key=='default':return self.default
        if not isinstance(key,str) or not re.fullmatch(r'[a-f0-9]{32}',key):raise CatalogError(tr('Invalid board ID.', 'Некорректный номер доски.'))
        with self.lock:
            if key not in self.loaded:
                path=self.root/(key+'.json')
                if not path.exists() and not path.with_suffix('.backup.json').exists():raise CatalogError(tr('Board not found.', 'Доска не найдена.'),404)
                self.loaded[key]=Store(path)
            return self.loaded[key]

    def listing(self):
        result=[]
        with self.lock:
            for key in ['default']+self.ids():
                try:
                    state=self.get(key).get()['state'];result.append({'id':key,'title':state['title'],
                        'revision':state['revision'],'objects':len(state['objects'])})
                except (OSError,ValueError,RuntimeError) as exc:
                    result.append({'id':key,'title':tr('Unavailable board', 'Доска недоступна'),'revision':0,'objects':0,
                                   'error':str(exc)[:300]})
        return {'boards':result,'default':'default'}

    def create(self,payload):
        import engine
        if not engine.identifier(payload.get('actor')) or not engine.identifier(payload.get('opId')):
            raise CatalogError(tr('Provide actor and opId to create a board.', 'Нужны actor и opId для безопасного создания.'))
        if set(payload)-{'actor','opId','title','sourceId','board'}:raise CatalogError(tr('Unknown field in the new board request.', 'Неизвестное поле создания доски.'))
        title=payload.get('title')
        if not engine.title_valid(title):raise CatalogError(tr('Enter a board name between 1 and 160 characters.', 'Название: 1–160 символов.'))
        if 'sourceId' in payload and 'board' in payload:raise CatalogError(tr('Choose either an existing board or board data.', 'Выберите источник либо готовую доску.'))
        key=hashlib.sha256((payload['actor']+':'+payload['opId']).encode('utf8')).hexdigest()[:32]
        fingerprint=hashlib.sha256(json.dumps(payload,sort_keys=True,ensure_ascii=False,allow_nan=False).encode('utf8')).hexdigest()
        with self.lock:
            path=self.root/(key+'.json')
            if key in self.loaded or path.exists() or path.with_suffix('.backup.json').exists():
                stored=self.get(key)
                if stored.state.get('_creation')!=fingerprint:raise CatalogError(tr('This opId was already used for a different board.', 'opId уже использован для другой доски.'),409)
                return dict(stored.get(),id=key)
            if len(self.ids())>=100:raise CatalogError(tr('This workspace can hold up to 100 boards.', 'В рабочем пространстве допускается до 100 отдельных досок.'))
            board={'title':title,'objects':{}}
            if 'sourceId' in payload:
                state=self.get(payload['sourceId']).get()['state'];board={k:state[k] for k in ('title','objects','voting')}
            elif 'board' in payload:
                if not isinstance(payload['board'],dict):raise CatalogError(tr('The board field must contain a board object.', 'board должен содержать объект доски.'))
                board=dict(payload['board'])
            board['title']=title.strip()
            initial=engine.initial_state()
            seed=engine.apply_operation(initial,{'actor':payload['actor'],'opId':payload['opId'],
                         'type':'replace','revision':initial['revision'],'board':board})
            seed['_creation']=fingerprint
            # One durable checkpoint publishes creation; retries rediscover by id.
            atomic_write(path,pack(seed))
            stored=Store(path);self.loaded[key]=stored
            return dict(stored.get(),id=key)


class Server(ThreadingHTTPServer):
    request_queue_size = 128
    # server_close must join in-flight handlers before callers remove storage.
    daemon_threads = False
    allow_reuse_address = False

    def __init__(self, port, store):
        super().__init__(("127.0.0.1", port), Handler)
        self.store = store
        self._catalog = None
        self._sharing = None
        self._catalog_lock = threading.RLock()
        self.origin = f"http://127.0.0.1:{self.server_port}"

    @property
    def sharing(self):
        with self._catalog_lock:
            if self._sharing is None:
                self._sharing = Sharing(self.store.path.parent / 'sharing.json', atomic_write)
            return self._sharing

    @property
    def catalog(self):
        # Server binds before the CLI loads its default Store.
        with self._catalog_lock:
            if self._catalog is None:self._catalog=BoardCatalog(self.store)
            return self._catalog

    def board_store(self,query):
        values=parse_qs(query).get('board',['default'])
        if len(values)!=1:raise CatalogError(tr('Specify exactly one board ID.', 'Нужен один номер доски.'))
        return self.catalog.get(values[0]) if values[0]!='default' else self.store


class Handler(BaseHTTPRequestHandler):
    server_version = "LocalBoard/1"

    def handle(self):
        try:
            super().handle()
        except (ConnectionError, TimeoutError):
            pass  # Closing a tab may abort its long poll or keep-alive socket.

    def setup(self):
        super().setup()
        self.connection.settimeout(35)

    def log_message(self, fmt, *args):
        pass  # Board contents and query parameters never enter logs.

    def reply(self, status, value, content_type="application/json; charset=utf-8"):
        body = value if isinstance(value, bytes) else encode(value)
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if getattr(self, '_access_cookie', None):
            self.send_header('Set-Cookie', 'meluet_access=' + self._access_cookie + '; HttpOnly; SameSite=Strict; Path=/')
        if getattr(self, '_participant_cookie', None):
            name, credential = self._participant_cookie
            self.send_header('Set-Cookie', name + '=' + credential + '; HttpOnly; SameSite=Strict; Path=/')
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        try:
            self.end_headers()
            self.wfile.write(body)
        except (ConnectionError, TimeoutError):
            pass

    def permitted(self, write=False):
        hosts = self.headers.get_all("Host", [])
        if hosts != [f"127.0.0.1:{self.server.server_port}"]:
            self.reply(403, {"error": "Invalid Host"})
            return False
        origins = self.headers.get_all("Origin", [])
        if (origins and origins != [self.server.origin]) or (write and not origins):
            self.reply(403, {"error": "Invalid Origin"})
            return False
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            self.reply(403, {"error": "Cross-site request denied"})
            return False
        return True

    @localized_request
    def do_GET(self):
        if not self.permitted():
            return
        parsed = urlsplit(self.path)
        if parsed.path == '/' and 'invite' in parse_qs(parsed.query):
            try:
                token = parse_qs(parsed.query)['invite'][0]
                who = self.server.sharing.identity(token)
                if not self.server.sharing.data['enabled'] or who['role'] == 'owner': raise AccessError(tr('Invalid invitation.', 'Некорректное приглашение.'))
                keep_owner = False
                try: keep_owner = self.server.sharing.identity(self.server.sharing.credential(self.headers))['role'] == 'owner'
                except AccessError: pass
                self.send_response(303)
                self.send_header('Location', '/?board=' + who['board'])
                if not keep_owner: self.send_header('Set-Cookie', 'meluet_access=' + token + '; HttpOnly; SameSite=Strict; Path=/')
                self.send_header('Referrer-Policy', 'no-referrer')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', '0')
                self.end_headers()
            except ValueError as exc: self.reply(403, {'error': str(exc), 'code': 'access'})
            return
        try:
            who, board, token = self.access(parsed)
        except ValueError as exc:
            self.reply(getattr(exc, 'status', 400), {'error': str(exc), 'code': 'access'}); return
        if parsed.path == "/api/health":
            self.reply(200, {"app": APP})
        elif parsed.path == '/api/versions':
            try:self.reply(200,Versions(self.server.catalog,atomic_write).listing(board))
            except (ValueError,OSError) as exc:self.reply(400,{'error':str(exc)})
        elif parsed.path == '/api/boards':
            try:self.reply(200,self.server.catalog.listing())
            except (ValueError,OSError,RuntimeError) as exc:self.reply(getattr(exc,'status',500),{'error':str(exc),'code':'boards'})
        elif parsed.path == '/api/sharing':
            try: self.reply(200, self.server.sharing.status(token, board))
            except AccessError as exc: self.reply(403, {'error': str(exc), 'code': 'access'})
        elif parsed.path == '/api/estimate':
            try:
                self.reply(200, estimate.read(self.server.board_store(parsed.query), self.server.sharing,
                    token, board, estimate.participant(self.headers, board, token)))
            except AccessError as exc:
                self.reply(403, {'error': str(exc), 'code': 'access'})
        elif parsed.path == '/api/ideas':
            try:
                self.reply(200, private_ideas.read(self.server.board_store(parsed.query), self.server.sharing,
                    token, board, private_ideas.participant(self.headers, board, token)))
            except ValueError as exc:
                self.reply(getattr(exc, 'status', 400), {'error': str(exc), 'code': 'ideas'})
            except (OSError, RuntimeError):
                self.reply(503, {'error': tr('Could not load the idea session. Try again later.', 'Не удалось прочитать сбор идей. Повторите позже.'), 'code': 'storage'})
        elif parsed.path == "/demo.json":
            path = ROOT / tr("demo.json", "demo.ru.json")
            if path.is_file() and path.resolve().parent == ROOT:
                self.reply(200, path.read_bytes())
            else:
                self.reply(404, {"error": tr('Sample board not found', 'Демонстрационная доска не найдена')})
        elif parsed.path == "/api/state":
            try:
                query = parse_qs(parsed.query)
                since = int(query["since"][0]) if "since" in query else None
                wait = min(25, max(0, float(query.get("wait", [0])[0])))
                value = self.server.board_store(parsed.query).get(since, wait)
                self.server.sharing.identity(token, board)  # A revoked long poll must not return data.
                self.reply(200, value)
            except ValueError as exc:
                self.reply(getattr(exc,'status',400), {"error": str(exc) or "Invalid polling parameters"})
            except (OSError,RuntimeError):
                self.reply(503,{'error':tr('Could not open this board. You can still open another board from the list.', 'Не удалось прочитать эту доску. Другие доски доступны в списке.'),'code':'storage'})
        elif parsed.path in STATIC:
            filename, mime = STATIC[parsed.path]
            path = ROOT / "web" / filename
            if path.is_file() and path.resolve().parent == (ROOT / "web").resolve():
                data = path.read_bytes()
                if filename == 'index.html':
                    data = data.replace(b'</head>', b'<link rel="stylesheet" href="/privateideas.css"><script type="module" src="/privateideas.js"></script></head>')
                    data = data.replace(b'</head>', b'<script type="module" src="/versions.js"></script></head>')
                    data = data.replace(b'</head>', b'<link rel="stylesheet" href="/sharing.css"><script type="module" src="/sharing.js"></script></head>')
                self.reply(200, data, mime)
            else:
                self.reply(404, {"error": "File not found"})
        else:
            self.reply(404, {"error": "Not found"})

    @localized_request
    def do_POST(self):
        self.close_connection = True
        if not self.permitted(write=True):
            return
        parsed=urlsplit(self.path)
        if parsed.path not in ("/api/op", "/api/presence", "/api/boards", "/api/sharing", "/api/login", "/api/versions", "/api/ideas", "/api/estimate"):
            self.reply(404, {"error": "Not found"})
            return
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            self.reply(415, {"error": "Expected JSON with Content-Length"})
            return
        try:
            who, board, token = self.access(parsed) if parsed.path != '/api/login' else ({}, 'default', '')
            store=self.server.board_store(parsed.query)
        except (ValueError,OSError,RuntimeError) as exc:
            self.reply(getattr(exc,'status',400),{'error':str(exc),'code':'board'});return
        try:
            lengths = self.headers.get_all("Content-Length", [])
            if len(lengths) != 1:
                raise ValueError("Expected one Content-Length")
            length = int(lengths[0])
            if not 0 < length <= MAX_BODY:
                self.reply(413, {"error": "Operation is too large"})
                return
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError("Incomplete body")
            payload = json.loads(body, object_pairs_hook=unique_pairs)
            if not isinstance(payload, dict):
                raise ValueError("Expected JSON object")
            operation = payload.get("op", payload)
        except (ValueError, TypeError, KeyError, RecursionError) as exc:
            value = {} if parsed.path == '/api/login' else store.get()
            value.update(error=str(exc)[:300], code=getattr(exc, "code", "invalid"))
            self.reply(getattr(exc, "status", 400), value)
            return
        # Transport reads and writes must never be reported as disk failures.
        try:
            if parsed.path == '/api/login':
                supplied = payload.get('credential', '')
                if not isinstance(supplied, str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', supplied): raise AccessError(tr('Invalid access key.', 'Некорректный ключ доступа.'))
                principal = self.server.sharing.identity(supplied)
                if not self.server.sharing.data['enabled']: raise AccessError(tr('Secure sharing is not enabled yet.', 'Безопасный обмен ещё не включён.'))
                self._access_cookie = supplied
                result = {'role': principal['role'], 'board': principal.get('board', 'default')}
            elif parsed.path == '/api/sharing':
                result, cookie = self.server.sharing.manage(token, board, payload)
                if cookie: self._access_cookie = cookie
            elif parsed.path == '/api/estimate':
                result, cookie = estimate.execute(store, self.server.sharing, token, board,
                    estimate.participant(self.headers, board, token), payload, atomic_write, pack)
                if cookie: self._participant_cookie = (estimate.cookie_name(board, token), cookie)
            elif parsed.path == '/api/ideas':
                result, cookie = private_ideas.execute(store, self.server.sharing, token, board,
                    private_ideas.participant(self.headers, board, token), payload, atomic_write, pack)
                if cookie: self._participant_cookie = (private_ideas.cookie_name(board, token), cookie)
            elif parsed.path == '/api/versions': result = Versions(self.server.catalog,atomic_write).execute(board,payload)
            elif parsed.path == '/api/boards': result = self.server.catalog.create(payload)
            elif parsed.path == '/api/presence':
                if payload.get('presentation') is not None and who['role'] not in ('owner', 'editor'):
                    raise AccessError(tr('Only an editor or the owner can present.', 'Вести показ может редактор или владелец.'))
                if not who.get('local') and who['role'] != 'owner': payload['actor'] = who['actor']
                result = store.presence(payload)
            else: result = store.apply(self.server.sharing.operation(who, operation), wait=.25)
        except StoreBusy:
            # Do not call store.get(): it would wait on the same busy lock.
            self.reply(503, {'error': tr('The board is saving. Retry the same request.', 'Доска сохраняется. Повторите тот же запрос.'), 'code': 'busy'})
            return
        except AccessError as exc:
            self.reply(403, {'error': str(exc), 'code': 'access'}); return
        except (ValueError, TypeError, KeyError, RecursionError) as exc:
            value = store.get()
            value.update(error=str(exc)[:300], code=getattr(exc, "code", "invalid"))
            self.reply(getattr(exc, "status", 400), value)
            return
        except PendingWrite:
            value = store.get()
            value.update(error=tr('The request is in the journal. Retry the same request to finish saving.', 'Команда записана в журнал. Повторите тот же запрос для завершения сохранения.'), code="pending")
            self.reply(503, value)
            return
        except OSError:
            value = store.get()
            value.update(error=tr('Could not save your change. Check disk space and write access to the data folder.', 'Не удалось сохранить доску. Изменение не применено. Проверьте свободное место и права доступа к папке данных.'), code="storage")
            self.reply(507, value)
            return
        self.reply(200, result)

    def access(self, parsed):
        values = parse_qs(parsed.query).get('board', ['default'])
        if len(values) != 1: raise CatalogError(tr('Specify exactly one board ID.', 'Нужен один номер доски.'))
        board = values[0]
        token = self.server.sharing.credential(self.headers)
        who = {'role': 'anonymous'}
        if parsed.path.startswith('/api/') and parsed.path != '/api/health':
            who = self.server.sharing.identity(token, board if parsed.path != '/api/boards' else None)
            if parsed.path in ('/api/boards','/api/versions'): self.server.sharing.owner(token)
        return who, board, token


def existing(port):
    try:
        opener = build_opener(ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{port}/api/health", timeout=2) as response:
            return json.load(response).get("app") == APP
    except (OSError, ValueError):
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--open", action="store_true", help="Open the board in your browser")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Port must be 1..65535")
    url = f"http://127.0.0.1:{args.port}/"
    if existing(args.port):
        if args.open:
            webbrowser.open(url)
        print("Board is already running: " + url)
        return 0
    server = None
    try:
        # Bind before loading: a concurrent second launch cannot touch persistence.
        server = Server(args.port, None)
        server.store = Store(args.data_dir / "state.json")
    except (OSError, RuntimeError) as exc:
        if server is not None:
            server.server_close()
        if existing(args.port):
            if args.open:
                webbrowser.open(url)
            return 0
        print(f"Cannot start board: {exc}", file=sys.stderr)
        return 1
    print(f"Board: {url}\nKeep this window open. Ctrl+C stops the server.", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
