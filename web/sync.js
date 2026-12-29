import {tr, apiFetch} from './i18n.js';
// Server snapshots are authoritative. Commands retain their opId on transport
// retries; version conflicts are reported to the editor instead of overwriting.
export function createSync(options = {}) {
  const notify = (key, value) => {
    try { options[key]?.(value); } catch (error) { console.error(error); }
  };
  const uuid = () => globalThis.crypto.randomUUID();
  let actor = uuid();
  try {
    // sessionStorage is copied by window.open. Only a genuine refresh may reuse it.
    if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
      actor = sessionStorage.getItem('whiteboard.actor') || actor;
    }
    sessionStorage.setItem('whiteboard.actor', actor);
  } catch { /* Private browsing can disallow storage; this window still has an id. */ }

  let state = null, instance = null, offset = 0, running = false;
  let boardId=new URLSearchParams(location.search).get('board')||'default';
  if(!/^(default|[a-f0-9]{32})$/.test(boardId))boardId='default';
  const endpoint=path=>path+(path.includes('?')?'&':'?')+'board='+encodeURIComponent(boardId);
  let lifecycle = null, draining = false, presenceBusy = false;
  let pollHealthy = false, writeHealthy = true, connectionFailed = false, status = '';
  let heartbeat = null, cursorTimer = null, lastPresence = 0;
  const retiredInstances = new Set();
  const queue = [];
  const presence = { actor, name: options.name || tr('Participant','Участник'), color: options.color || '#6244db', x: null, y: null };
  const updateStatus = () => {
    const next = !running ? 'offline' : !pollHealthy || !writeHealthy
      ? (state || connectionFailed ? 'offline' : 'connecting') : queue.length ? 'saving' : 'online';
    if (next !== status) { status = next; notify('onStatus', next); }
  };
  const accept = payload => {
    if (payload.instance && retiredInstances.has(payload.instance)) return;
    if (typeof payload.now === 'number') offset = payload.now - Date.now();
    const switched = payload.instance && instance !== payload.instance;
    if (switched) {
      if (instance) retiredInstances.add(instance);
      if(payload.recovered)notify('onRecovered', true);
      instance = payload.instance;
    }
    // The same instance/revision is immutable. A write response and a poll can
    // deliver it together; only the first needs a full application render.
    if (payload.state && Number.isInteger(payload.state.revision) &&
        (switched || !state || payload.state.revision > state.revision)) {
      state = payload.state;
      notify('onState', state);
    }
  };
  const sleep = (ms, signal) => new Promise(resolve => {
    if (signal.aborted) { resolve(); return; }
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
  const backoff = attempt => Math.min(8000, 350 * 2 ** Math.min(attempt, 5)) * (0.8 + Math.random() * 0.4);
  const advanceQueuedVersions = (item, payload) => {
    const receipt = payload.operation;
    // Sharing may canonicalize actor. This receipt belongs to this HTTP request
    // by its exact opId; only a fresh commit carries a snapshot of its own result.
    if (receipt?.applied !== true || receipt.opId !== item.body.opId ||
        !payload.instance || payload.instance !== instance || item.body.type !== 'batch') return;
    for (const change of item.body.changes || []) {
      if (change.action !== 'update') continue;
      const after = payload.state?.objects?.[change.id];
      if (!after || after.version !== payload.state.revision) continue;
      for (const next of queue) {
        if (next === item || next.sent || next.body.type !== 'batch') continue;
        for (const pending of next.body.changes || []) {
          if (['update', 'delete'].includes(pending.action) && pending.id === change.id &&
              pending.version === change.version) pending.version = after.version;
        }
      }
    }
  };
  async function request(url, body, signal, timeout = 12000) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeout);
    try {
      if (signal.aborted) controller.abort();
      const response = await apiFetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store', signal: controller.signal,
      });
      const payload = await response.json();
      return { response, payload };
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
  }
  async function poll(signal) {
    let failures = 0;
    while (!signal.aborted) {
      try {
        // A new/recovering lifecycle needs an immediate health snapshot, even
        // when it still has cached state. Long-polling that cache hides recovery.
        const since = pollHealthy ? state?.revision ?? -1 : -1;
        const { response, payload } = await request(endpoint(`/api/state?since=${since}&wait=${pollHealthy && state ? 15 : 0}`), undefined, signal, 22000);
        if (signal.aborted) return;
        if (!response.ok || !payload.state) throw new Error(tr('Couldn’t load the board.','Не удалось получить доску'));
        accept(payload);
        failures = 0; pollHealthy = true; connectionFailed = false; updateStatus();
        // Avoid spinning when another tab keeps changing presence or a proxy returns immediately.
        await sleep(40, signal);
      } catch {
        if (signal.aborted) return;
        pollHealthy = false; connectionFailed = true; updateStatus();
        await sleep(backoff(failures++), signal);
      }
    }
  }
  async function drain(signal) {
    if (draining || signal.aborted) return;
    draining = true;
    let failures = 0;
    try {
      while (queue.length && !signal.aborted) {
        const item = queue[0];
        try {
          // Once attempted, this exact body is immutable across transport retries.
          item.sent = true;
          const { response, payload } = await request(endpoint('/api/op'), item.body, signal);
          if (signal.aborted) return;
          if ((response.status >= 500 && response.status !== 507) || response.status === 408 || response.status === 429) throw new Error('transport');
          accept(payload);
          if (!response.ok) {
            const error = new Error(payload.error || tr('The server rejected the change.','Изменение не принято сервером'));
            error.code = payload.code; error.status = response.status;
            queue.shift(); item.reject(error); notify('onError', error.message);
          } else {
            if (!payload.state) throw new Error('Missing snapshot');
            advanceQueuedVersions(item, payload);
            queue.shift(); item.resolve(state);
          }
          failures = 0; writeHealthy = true; updateStatus();
        } catch {
          if (signal.aborted) return;
          writeHealthy = false; connectionFailed = true; updateStatus();
          await sleep(backoff(failures++), signal);
        }
      }
    } finally {
      draining = false;
      // A new lifecycle can begin while the old fetch is unwinding.
      if (running && lifecycle.signal !== signal && queue.length) void drain(lifecycle.signal);
    }
  }
  async function sendPresence() {
    if (!running || presenceBusy) return;
    const signal = lifecycle.signal;
    presenceBusy = true; lastPresence = Date.now();
    try {
      const { response, payload } = await request(endpoint('/api/presence'), { ...presence }, signal, 5000);
      if (!signal.aborted && response.ok && Array.isArray(payload.peers)) notify('onPresence', payload.peers);
    } catch { /* The state channel owns connection status; heartbeat retries in 2s. */ }
    finally { presenceBusy = false; }
  }
  return {
    actor,
    getState: () => state,
    getBoardId:()=>boardId,
    switchBoard(id){
      if(!/^(default|[a-f0-9]{32})$/.test(id))throw Error(tr('Invalid board ID.','Некорректный номер доски.'));
      if(queue.length)throw Error(tr('Wait for your changes to save before switching boards.','Дождитесь сохранения правок перед переключением.'));
      if(id===boardId)return;
      this.stop();boardId=id;state=null;instance=null;retiredInstances.clear();
      presence.x=presence.y=null;notify('onPresence',[]);notify('onBoard',id);
      // Closing a presentation can republish its old frame in onBoard. Clear
      // the board-scoped payload after all callbacks, before the new heartbeat.
      presence.presentation={active:false,frameId:'',sequence:0};
      const next=new URL(location.href);if(id==='default')next.searchParams.delete('board');else next.searchParams.set('board',id);history.replaceState(null,'',next);window.dispatchEvent(new Event('meluet-board'));
      this.start();
    },
    hasPending: () => queue.length>0,
    now: () => Date.now() + offset,
    start() {
      if (running) return;
      running = true; lifecycle = new AbortController();
      pollHealthy = false; writeHealthy = true; connectionFailed = false; updateStatus();
      void poll(lifecycle.signal); void drain(lifecycle.signal); void sendPresence();
      heartbeat = setInterval(sendPresence, 2000);
    },
    stop() {
      running = false; lifecycle?.abort();
      clearInterval(heartbeat); clearTimeout(cursorTimer); cursorTimer = null;
      while (queue.length) queue.shift().reject(new Error(tr('Sync stopped.','Синхронизация остановлена')));
      updateStatus();
    },
    send(cmd) {
      const access=window.MeluetAccess,role=access?.role;
      const comment=cmd.type==='comment'||(cmd.type==='batch'&&Array.isArray(cmd.changes)&&cmd.changes.length&&cmd.changes.every(c=>c.action==='create'&&c.object?.shape==='comment'));
      if(access?.pending===true)return Promise.reject(new Error(tr('Checking your permissions. Please wait.','Проверяем права доступа. Подождите.')));
      if(!['owner','editor'].includes(role)&&!(role==='commenter'&&comment))return Promise.reject(new Error(tr('Your role doesn’t allow this change.','У вашей роли нет прав на изменение.')));
      if (!running) return Promise.reject(new Error(tr('Sync hasn’t started.','Синхронизация не запущена')));
      let copy;
      try { copy = JSON.parse(JSON.stringify(cmd)); }
      catch { return Promise.reject(new Error(tr('Couldn’t prepare the change.','Не удалось подготовить изменение'))); }
      return new Promise((resolve, reject) => {
        queue.push({ body: { ...copy, actor, opId: uuid() }, resolve, reject });
        updateStatus(); void drain(lifecycle.signal);
      });
    },
    setPresence(value) {
      for (const key of ['name', 'color', 'x', 'y', 'presentation']) {
        if (Object.hasOwn(value, key)) presence[key] = value[key];
      }
      if (presence.x == null || presence.y == null) presence.x = presence.y = null;
      if (!running || cursorTimer !== null) return;
      cursorTimer = setTimeout(() => { cursorTimer = null; void sendPresence(); }, Math.max(0, 120 - (Date.now() - lastPresence)));
    },
  };
}
