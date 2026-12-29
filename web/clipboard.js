import {tr} from './i18n.js';
import {validateTask} from './taskdata.js';
/** User-initiated object clipboard. Ordinary text, image and editor events pass through. */
export const OBJECT_MIME='application/x-meluet-objects+json';
export const MAX_CLIPBOARD_OBJECTS=950;
const FORMAT='meluet.objects',MAX_TEXT=3*1024*1024,ID=/^[A-Za-z0-9_-]{1,128}$/;
const tooLarge=raw=>raw.length>MAX_TEXT||new TextEncoder().encode(raw).byteLength>MAX_TEXT;
const types=new Set(['sticky','text','shape','matrix','table','edge','layer','task']);
const node=o=>o.type!=='edge'&&o.type!=='layer';
const fail=message=>{throw Error(message);};
export function selectionPayload(state,selectedIds){
 const objects=Object.values(state?.objects||{}),byId=new Map(objects.map(o=>[o.id,o])),chosen=new Set([...selectedIds].filter(id=>byId.has(id)));
 if(!chosen.size)return null;
 // Explicitly selected edges carry their endpoint objects. Unselected boundary edges stay out.
 for(const id of [...chosen]){const edge=byId.get(id);if(edge.type==='edge'){chosen.add(edge.from);chosen.add(edge.to);}}
 let changed=true;while(changed){changed=false;for(const o of objects)if(!chosen.has(o.id)&&(o.frame&&chosen.has(o.frame)||o.shape==='comment'&&o.anchor&&chosen.has(o.anchor)||o.mindParent&&chosen.has(o.mindParent))){chosen.add(o.id);changed=true;}}
 for(const edge of objects)if(edge.type==='edge'&&chosen.has(edge.from)&&chosen.has(edge.to))chosen.add(edge.id);
 for(const id of [...chosen]){const layer=byId.get(byId.get(id)?.layer);if(layer?.type==='layer')chosen.add(layer.id);}
 const copies=objects.filter(o=>chosen.has(o.id)).map(o=>{const copy=structuredClone(o);delete copy.version;return copy;});
 if(!copies.some(node))return null;
 if(copies.length>MAX_CLIPBOARD_OBJECTS)fail(tr('You can copy up to 950 objects at a time.','За один раз можно скопировать не больше 950 объектов.'));
 const raw=JSON.stringify({format:FORMAT,version:1,objects:copies});if(tooLarge(raw))fail(tr('Too much data to paste at once. Copy fewer objects.','Слишком много данных для одной вставки. Скопируйте меньше объектов.'));return raw;
}
export function parsePayload(raw){
 if(typeof raw!=='string'||tooLarge(raw))fail(tr('Too much data to paste at once.','Слишком много данных для одной вставки.'));
 const unreadable=tr('Couldn’t read objects from the clipboard.','Не удалось прочитать объекты из буфера обмена.');
 let payload;
 try{payload=JSON.parse(raw);}catch{fail(unreadable);}
 if(!payload||payload.format!==FORMAT||payload.version!==1||!Array.isArray(payload.objects)||
    !payload.objects.length||payload.objects.length>MAX_CLIPBOARD_OBJECTS)fail(unreadable);
 const byId=new Map();
 for(const o of payload.objects){
   if(!o||Array.isArray(o)||typeof o.id!=='string'||!ID.test(o.id)||byId.has(o.id)||!types.has(o.type))
     fail(tr('The clipboard contains invalid objects.','Некорректные объекты в буфере обмена.'));
   byId.set(o.id,o);
   if(node(o)&&(!Number.isFinite(o.x)||!Number.isFinite(o.y)))
     fail(tr('Invalid object position.','Некорректное положение объекта.'));
 }
 if(!payload.objects.some(node))fail(tr('The clipboard has no objects to paste.','В буфере обмена нет объектов для вставки.'));
 for(const o of payload.objects)if(o.type==='task')validateTask(o);
 for(const o of payload.objects)if(o.type==='edge'&&(!byId.has(o.from)||!byId.has(o.to)||!node(byId.get(o.from))||!node(byId.get(o.to))))fail(tr('The clipboard is missing an object connected to an arrow.','В буфере обмена отсутствует объект, к которому привязана стрелка.'));
 return payload;
}
export function clonePayload(payload,{center,ordinal=1,idFactory=()=>crypto.randomUUID()}){
 const objects=payload.objects,byId=new Map(objects.map(o=>[o.id,o])),ids=new Map(objects.map(o=>[o.id,idFactory()])),groups=new Map(),nodes=objects.filter(node);
 const left=Math.min(...nodes.map(o=>o.x)),top=Math.min(...nodes.map(o=>o.y)),right=Math.max(...nodes.map(o=>o.x+(o.w||182))),bottom=Math.max(...nodes.map(o=>o.y+(o.h||118))),dx=center.x-(left+right)/2+32*ordinal,dy=center.y-(top+bottom)/2+34*ordinal;
 return objects.map(o=>{const copy=structuredClone(o);copy.id=ids.get(o.id);delete copy.version;
  if(node(o)){copy.x+=dx;copy.y+=dy;}if(o.type==='edge'){copy.from=ids.get(o.from);copy.to=ids.get(o.to);}
  for(const key of ['frame','mindParent','anchor','layer'])if(key in copy){const target=byId.get(copy[key]),allowed=key==='frame'?target?.shape==='frame':key==='layer'?target?.type==='layer':target&&node(target);copy[key]=allowed?ids.get(copy[key]):'';}
  if(copy.group){if(!groups.has(copy.group))groups.set(copy.group,idFactory());copy.group=groups.get(copy.group);}return copy;
 });
}
export function initObjectClipboard({canvas,store,getState,inEditor,toast=()=>{}}){
 let lastRaw='',ordinal=0,requestSerial=0;
 const invalidate=()=>{requestSerial++;lastRaw='';ordinal=0;};window.addEventListener('meluet-board',invalidate);window.addEventListener('pagehide',invalidate);
 const onCopy=e=>{if(e.defaultPrevented||!canvas.host.contains(e.target)||inEditor(e.target))return;try{const raw=selectionPayload(getState(),canvas.selectedIds);if(!raw||!e.clipboardData)return;e.clipboardData.setData(OBJECT_MIME,raw);e.clipboardData.setData('text/plain',raw);e.preventDefault();toast(tr('Objects copied.','Объекты скопированы.'));}catch(error){toast(error.message);}};
 const onPaste=e=>{
  if(e.defaultPrevented||!canvas.host.contains(e.target)||inEditor(e.target))return;
  const plain=e.clipboardData?.getData('text/plain')||'',raw=e.clipboardData?.getData(OBJECT_MIME)||(plain.startsWith('{"format":"meluet.objects",')?plain:'');if(!raw)return;
  e.preventDefault();e.stopImmediatePropagation();if(!canvas.canEdit()){toast(tr('This board is read-only.','Эта доска доступна только для просмотра.'));return;}
  try{const payload=parsePayload(raw);if(raw!==lastRaw){lastRaw=raw;ordinal=0;}const copies=clonePayload(payload,{center:canvas.center(),ordinal:++ordinal}),boardId=store.getBoardId?.(),origin=document.activeElement,ticket=++requestSerial;
   // One atomic batch stays in the existing write queue and has one undo entry.
   Promise.resolve(store.send({type:'batch',changes:copies.map(object=>({action:'create',object}))})).then(()=>{
    if(ticket!==requestSerial||store.getBoardId?.()!==boardId||document.activeElement!==origin)return;
    canvas.select(copies.filter(o=>o.type!=='layer').map(o=>o.id));canvas.host.focus({preventScroll:true});toast(tr('Objects pasted.','Объекты вставлены.'));
   }).catch(error=>toast(error.message||tr('Couldn’t paste objects.','Не удалось вставить объекты.')));
  }catch(error){toast(error.message||tr('Couldn’t read objects from the clipboard.','Не удалось прочитать объекты из буфера обмена.'));}
 };
 document.addEventListener('copy',onCopy);document.addEventListener('paste',onPaste,true);
 return{destroy(){invalidate();window.removeEventListener('meluet-board',invalidate);window.removeEventListener('pagehide',invalidate);document.removeEventListener('copy',onCopy);document.removeEventListener('paste',onPaste,true);}};
}
