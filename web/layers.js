import {tr} from './i18n.js';
/** Layers are ordinary versioned domain objects: history and CAS stay shared. */
export function layerLocked(state,object){return !!state?.objects?.[object.layer]?.locked;}
export function objectOrder(state,o){return (o.shape==='comment'?1e12:0)+(state?.objects?.[o.layer]?.z||0)*200001+(o.z??(o.type==='matrix'||o.shape==='frame'?-1000:0));}
export function visibleObjects(state){
 const all=Array.isArray(state?.objects)?state.objects:Object.values(state?.objects||{}),byId=new Map(all.map(o=>[o.id,o]));
 const visible=o=>{if(!o||o.type==='layer'||byId.get(o.layer)?.visible===false)return false;if(o.shape==='comment'&&o.anchor&&!visible(byId.get(o.anchor)))return false;const seen=new Set([o.id]);let parent=o.mindParent;while(parent){if(seen.has(parent))return false;seen.add(parent);const p=byId.get(parent);if(!p||p.mindCollapsed||byId.get(p.layer)?.visible===false)return false;parent=p.mindParent;}return true;};
 return all.filter(o=>visible(o)&&(o.type!=='edge'||visible(byId.get(o.from))&&visible(byId.get(o.to))))
  .sort((a,b)=>(byId.get(a.layer)?.z||0)-(byId.get(b.layer)?.z||0));
}
export function initLayers({store,canvas,toast}){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=el('button',tr('Layers', 'Слои'));button.id='layers-open';button.type='button';button.setAttribute('aria-expanded','false');
 document.getElementById('files').insertBefore(button,document.getElementById('save-detail'));
 const panel=el('section',undefined,'layers-panel wb-local-ui');panel.hidden=true;panel.setAttribute('aria-label',tr('Board layers', 'Слои доски'));
 const header=el('header'),title=el('h2',tr('Layers', 'Слои')),close=el('button',tr('Close', 'Закрыть'));header.append(title,close);panel.append(header);
 const content=el('div');panel.append(content);document.body.append(panel);
 const send=async changes=>{try{await store.send({type:'batch',changes});}catch(e){toast(e.message);}};
 const update=(o,patch)=>send([{action:'update',id:o.id,version:o.version,patch}]);
 function render(){
  if(panel.hidden||content.contains(document.activeElement)&&document.activeElement.matches('input,select'))return;
  const state=store.getState();if(!state)return;const objects=Object.values(state.objects),layers=objects.filter(o=>o.type==='layer').sort((a,b)=>(b.z||0)-(a.z||0));content.replaceChildren();
  const create=el('button',tr('Create layer', 'Создать слой'));create.type='button';create.onclick=()=>send([{action:'create',object:{id:crypto.randomUUID(),type:'layer',name:tr('New layer', 'Новый слой'),visible:true,locked:false,z:Math.min(100000,Math.max(0,...layers.map(o=>o.z||0))+1)}}]);content.append(create);
  const help=el('p',layers.length?tr('Layers are listed from front to back. Hiding or locking a layer affects everyone.', 'Порядок сверху вниз. Скрытие и блокировка общие для всех участников.'):tr('Create a layer, then select objects on the canvas and move them into it.', 'Создайте слой, выделите объекты и перенесите их в него.'),'layers-help');content.append(help);
  for(const layer of layers){
   const row=el('section',undefined,'layer-row');row.dataset.layer=layer.id;
   const name=el('input');name.value=layer.name;name.maxLength=160;name.setAttribute('aria-label',tr('Layer name', 'Название слоя'));name.onchange=()=>{if(name.value.trim())update(layer,{name:name.value.trim()});else{name.value=layer.name;toast(tr('Enter a layer name.', 'Укажите название слоя.'));}name.blur();};row.append(name);
   const count=el('span',tr('Objects', 'Объектов')+' · '+objects.filter(o=>o.layer===layer.id).length);row.append(count);
   const actions=el('div',undefined,'layer-actions');
   for(const [text,fn,disabled] of [
    [layer.visible?tr('Hide', 'Скрыть'):tr('Show', 'Показать'),()=>update(layer,{visible:!layer.visible})],
    [layer.locked?tr('Unlock', 'Разблокировать'):tr('Lock', 'Блокировать'),()=>update(layer,{locked:!layer.locked})],
    [tr('Select', 'Выделить'),()=>{canvas.select(objects.filter(o=>o.layer===layer.id).map(o=>o.id));}],
    [tr('Move up', 'Выше'),()=>reorder(layer,1)],
    [tr('Move down', 'Ниже'),()=>reorder(layer,-1)],
    [tr('Delete layer', 'Удалить слой'),()=>send([{action:'delete',id:layer.id,version:layer.version}]),layer.locked]
   ]){const b=el('button',text);b.type='button';b.onclick=fn;b.disabled=!!disabled;actions.append(b);}row.append(actions);content.append(row);
  }
  const assign=el('label',tr('Move selection to layer', 'Перенести выделенное в слой')),select=el('select');select.setAttribute('aria-label',tr('Layer for selected objects', 'Слой выделенных объектов'));select.add(new Option(tr('No layer', 'Без слоя'),''));for(const layer of layers)select.add(new Option(layer.name,layer.id));assign.append(select);content.append(assign);
  const move=el('button',tr('Move selection', 'Перенести выделенное'));move.type='button';move.onclick=()=>{const selected=canvas.selection;if(!selected.length)return toast(tr('Select objects on the canvas first.', 'Сначала выделите объекты на холсте.'));send(selected.map(o=>({action:'update',id:o.id,version:o.version,patch:{layer:select.value}})));};content.append(move);
  const convert=el('button',tr('Create layer from group', 'Создать слой из группы'));convert.type='button';convert.onclick=()=>{const first=canvas.selection[0];if(!first?.group)return toast(tr('Select an object in a group.', 'Выделите объект существующей группы.'));const members=objects.filter(o=>o.group===first.group),id=crypto.randomUUID();send([{action:'create',object:{id,type:'layer',name:tr('Layer from group', 'Слой из группы'),visible:true,locked:false,z:layers.length+1}},...members.map(o=>({action:'update',id:o.id,version:o.version,patch:{layer:id}}))]);};content.append(convert);
  content.append(el('p',tr('Deleting a layer leaves its objects on the board. Use Undo to restore the layer.', 'При удалении слоя объекты сохраняются без слоя. Отменить можно общей кнопкой отмены.'),'layers-help'));
  function reorder(layer,delta){const ascending=[...layers].reverse(),i=ascending.findIndex(o=>o.id===layer.id),j=i+delta;if(j<0||j>=ascending.length)return;[ascending[i],ascending[j]]=[ascending[j],ascending[i]];send(ascending.map((o,z)=>({action:'update',id:o.id,version:o.version,patch:{z}})));}
 }
 function hide(){panel.hidden=true;button.setAttribute('aria-expanded','false');document.getElementById('file-menu').focus();}
 button.onclick=()=>{panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));document.getElementById('files').hidden=true;if(!panel.hidden){render();close.focus();}};close.onclick=hide;panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();hide();}};
 return {update:render,close:hide};
}
