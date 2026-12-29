import {tr} from './i18n.js';
import {frameMemberIds,frameViewBounds} from './framebounds.js';
/** Explicit frame ownership and lossless exports of one frame. */
export function frameBoard(state,id){
 const root=state.objects[id];if(root?.shape!=='frame')throw Error(tr('This frame no longer exists.', 'Кадр больше не существует.'));
 const selected=frameMemberIds(state,id);
 const objects={};for(const key of selected){const o=structuredClone(state.objects[key]);if(o.mindParent&&!selected.has(o.mindParent))o.mindParent='';if(o.frame&&!selected.has(o.frame))o.frame='';if(o.anchor&&!selected.has(o.anchor))o.anchor='';objects[key]=o;}
 for(const o of Object.values(objects))if(o.layer&&state.objects[o.layer])objects[o.layer]=structuredClone(state.objects[o.layer]);
 return {title:root.text||state.title,objects};
}
export function initFrames({store,canvas,toast}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const panel=el('section');panel.className='table-editor frame-editor wb-local-ui';panel.hidden=true;panel.setAttribute('aria-label',tr('Frame contents', 'Содержимое кадра'));document.body.append(panel);let id=null;
 async function commit(changes){if(!changes.length)return toast(tr('No objects to update.', 'Нет объектов для изменения.'));try{await store.send({type:'batch',revision:store.getState().revision,changes});render();}catch(e){toast(e.message);}}
 function focusObject(objectId){canvas.focus(objectId);const node=canvas.world.querySelector(`.wb-object[data-id="${CSS.escape(objectId)}"]`);(node||canvas.host).focus({preventScroll:true});}
 function close(){panel.hidden=true;if(id&&canvas.selectedIds.size===1&&canvas.selectedIds.has(id))focusObject(id);else canvas.host.focus({preventScroll:true});}
 function render(){if(panel.hidden)return;const state=store.getState(),frame=state?.objects[id];if(frame?.shape!=='frame'){close();return;}const members=Object.values(state.objects).filter(o=>o.frame===id),locked=frame.locked||state.objects[frame.layer]?.locked;panel.replaceChildren();const head=el('header'),h=el('h2',tr('Frame contents', 'Содержимое кадра')),dismiss=el('button',tr('Close', 'Закрыть'));dismiss.type='button';dismiss.onclick=close;head.append(h,dismiss);panel.append(head,el('p',frame.text||tr('Untitled', 'Без названия')),el('p',tr('Attached objects', 'Объектов в кадре')+' · '+members.length));
  const fitLabel=el('label'),fit=el('input');fit.type='checkbox';fit.checked=frame.frameFit===true;fit.disabled=!!locked||!['owner','editor'].includes(window.MeluetAccess?.role||'owner');fit.onchange=()=>commit([{action:'update',id:frame.id,version:frame.version,patch:{frameFit:fit.checked}}]);fitLabel.append(fit,document.createTextNode(tr('Fit the view to the attached objects when presenting or exporting', 'Учитывать привязанное содержимое при показе и экспорте')));fitLabel.style.display='block';panel.append(fitLabel);
  const action=(title,fn,disabled=locked)=>{const b=el('button',title);b.type='button';b.disabled=!!disabled;b.onclick=fn;b.style.margin='6px 6px 6px 0';panel.append(b);};
  action(tr('Attach objects inside frame', 'Включить объекты внутри'),()=>{const inside=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type)&&o.id!==id&&!o.frame&&o.x>=frame.x&&o.y>=frame.y&&o.x+o.w<=frame.x+frame.w&&o.y+o.h<=frame.y+frame.h);commit(inside.map(o=>({action:'update',id:o.id,version:o.version,patch:{frame:id}})));});
  action(tr('Attach selected objects', 'Включить выделенные объекты'),()=>{const selected=canvas.selection.filter(o=>o.id!==id);commit(selected.map(o=>({action:'update',id:o.id,version:o.version,patch:{frame:id}})));});
  action(tr('Select contents', 'Выделить содержимое'),()=>canvas.select(members.map(o=>o.id)),false);
  action(tr('Detach contents', 'Отсоединить содержимое'),()=>commit(members.map(o=>({action:'update',id:o.id,version:o.version,patch:{frame:''}}))));
  action(tr('Frame · JSON', 'Кадр · JSON'),async()=>{try{const {downloadFile,serializeBoard}=await import('./exchange.js');downloadFile('frame.json',serializeBoard(frameBoard(store.getState(),id)));}catch(e){toast(e.message);}},false);
  action(tr('Frame · SVG', 'Кадр · SVG'),async()=>{try{const {boardSVG,downloadFile}=await import('./exchange.js');const subset=frameBoard(store.getState(),id);const {source}=await boardSVG(subset);const b=frameViewBounds(subset,id,{raw:true});const xml=new DOMParser().parseFromString(source,'image/svg+xml');const root=xml.documentElement;root.setAttribute('viewBox',`${b.x} ${b.y} ${b.w} ${b.h}`);root.setAttribute('width',b.w);root.setAttribute('height',b.h);downloadFile('frame.svg',new XMLSerializer().serializeToString(root),'image/svg+xml');}catch(e){toast(e.message);}},false);
  const help=el('p',tr('Only attached objects move with the frame. Resizing or deleting the frame leaves its contents intact.', 'Перемещение кадра переносит только явно включённые объекты. Размер кадра меняется независимо от содержимого. При удалении кадра объекты сохраняются.'));help.className='table-help';panel.append(help);
  for(const o of members){const title=(o.text||o.id).slice(0,70),b=el('button',title);b.type='button';b.dataset.frameMember=o.id;b.setAttribute('aria-label',tr('Go to object ', 'Перейти к объекту: ')+title);if(canvas.host.id)b.setAttribute('aria-controls',canvas.host.id);b.onclick=()=>{panel.hidden=true;focusObject(o.id);};b.style.display='block';b.style.marginTop='8px';panel.append(b);}
 }
 canvas.cb.onFrame=idValue=>{id=idValue;panel.hidden=false;render();panel.querySelector('button').focus();};panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};
 return {update:render,close};
}
