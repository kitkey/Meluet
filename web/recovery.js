import {tr} from './i18n.js';
/** Local rejected text only: never persists or sends a draft automatically. */
export function createRecoveryQueue() {
  const entries = [];
  let sequence = 0, selected = null;
  const index = () => entries.findIndex(entry => entry.id === selected);
  const view = entry => entry ? { ...entry, context: { ...entry.context } } : null;
  return {
    add(text, context = {}) {
      const entry = { id: ++sequence, text: String(text), context: { ...context }, copied: false, copyFailed: false };
      entries.push(entry);
      if (selected === null) selected = entry.id;
      return view(entry);
    },
    get current() { return view(entries[index()]); },
    find(id) { return view(entries.find(entry => entry.id === id)); },
    get count() { return entries.length; },
    get position() { return index() + 1; },
    hasUnsaved: () => entries.some(entry => !entry.copied),
    next() {
      if (entries.length) selected = entries[(index() + 1) % entries.length].id;
      return this.current;
    },
    markCopied(id) {
      const entry = entries.find(entry => entry.id === id);
      if (!entry) return false;
      entry.copied = true; entry.copyFailed = false; return true;
    },
    markCopyFailed(id) {
      const entry = entries.find(entry => entry.id === id);
      if (!entry) return false;
      entry.copyFailed = true; return true;
    },
    discard(id) {
      const at = entries.findIndex(entry => entry.id === id);
      if (at < 0) return false;
      entries.splice(at, 1);
      if (selected === id) selected = entries[Math.min(at, entries.length - 1)]?.id ?? null;
      return true;
    },
  };
}

/** Capture primitive source values before editing, never in a late failure. */
export function captureDraftSource({boardId,boardTitle,objectId,objectType,baseVersion,baseText}) {
  return Object.freeze({boardId,boardTitle,objectId,objectType,baseVersion,baseText:String(baseText ?? '')});
}

export function canRestoreDraft(context) {
  return !!context && /^(default|[a-f0-9]{32})$/.test(context.boardId || '') &&
    /^[A-Za-z0-9_-]{1,128}$/.test(context.objectId || '');
}

const restoreError = (message,code) => Object.assign(new Error(message),{code});
export function draftRestoreTarget(context,state,activeBoard) {
  if (!canRestoreDraft(context) || activeBoard !== context.boardId)
    throw restoreError(tr('Open the original board to restore your text.','Откройте исходную доску для восстановления.'),'source-board');
  const object = state?.objects?.[context.objectId];
  const text = typeof object?.text === 'string' ? object.text : object?.type === 'edge' && object.text === undefined ? '' : null;
  if (!object || object.id !== context.objectId || !Number.isInteger(object.version) || object.version<1 || text === null)
    throw restoreError(tr('The original object was deleted or is unavailable. Your draft is still available.','Исходный объект удалён или недоступен. Черновик сохранён.'),'source-object');
  if (context.objectType && object.type !== context.objectType)
    throw restoreError(tr('The original object was replaced with a different type. Your draft is still available.','Исходный объект был заменён другим типом. Черновик сохранён.'),'source-object');
  return Object.freeze({boardId:context.boardId,objectId:context.objectId,objectType:object.type,version:object.version,text,
    locked:!!object.locked || !!object.layer && !!state.objects[object.layer]?.locked});
}

export function draftRestoreCommand(entry,target,activeBoard) {
  if (!canRestoreDraft(entry.context) || activeBoard !== entry.context.boardId ||
      target.boardId !== entry.context.boardId || target.objectId !== entry.context.objectId)
    throw restoreError(tr('Open the original board to restore your text.','Откройте исходную доску для восстановления.'),'source-board');
  if (!Number.isInteger(target.version) || target.version<1 || target.locked)
    throw restoreError(tr('Unlock the original object and its layer first.','Сначала разблокируйте исходный объект и его слой.'),'source-object');
  return {type:'batch',changes:[{action:'update',id:target.objectId,version:target.version,patch:{text:entry.text}}]};
}
