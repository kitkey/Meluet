import './access.js';
import {setupNotebook, boardInsets, branchReader} from './notebook.js';
import {createSync} from './sync.js';
import {createRecoveryQueue,canRestoreDraft,draftRestoreTarget,draftRestoreCommand} from './recovery.js';
import {CanvasBoard} from './canvas.js';
import {createSessionUI, formatTime} from './session.js';
import {initExchange,parseDelimited} from './exchange.js';
import {initObjectClipboard} from './clipboard.js';
import {initStudio} from './studio.js';
import {initMedia} from './media.js';
import {initMind,initPresentation} from './table.js';
import {drawIcons} from './icons.js';
import {initLayers} from './layers.js';
import {initTables} from './tableops.js';
import {initMindTree} from './mindtree.js';
import {initFrames} from './frames.js';
import {initLivePresentation} from './livepresent.js';

const $ = id => document.getElementById(id);
const bind = (id,handler) => $(id).addEventListener('click',handler);
const element = (tag,text,cls) => {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  if(cls) node.className=cls;
  return node;
};
const small=matchMedia('(max-width:760px),(max-height:560px)');
const panel=$('session-panel'), timer=$('timer-popover'), modal=$('modal');
const popups={'file-menu':'files', 'timer-toggle':'timer-popover',participants:'people'};
const tooltips={sticky:'Нажмите на холст, чтобы разместить стикер',text:'Выберите место для текста',connect:'Выберите два объекта по очереди',matrix:'Выберите левый верхний угол матрицы',pan:'Потяните холст для перемещения'};
const colors={yellow:'Жёлтый',pink:'Розовый',orange:'Оранжевый',green:'Зелёный',blue:'Голубой',lilac:'Сиреневый'};
let board,tool='select',defaultColor='yellow',currentId=null,toastTimeout,autoFit=true;
let peers=[],finishedAt=null;
const recovery=createRecoveryQueue(),copyingDrafts=new Set();
let recoveryView=null;
const restoringDrafts=new Set();let restoreView=null,restoreSession=0;
const recoveryButton=element('button','Черновики');recoveryButton.id='recovery-drafts';recoveryButton.type='button';recoveryButton.hidden=true;
$('files').insertBefore(recoveryButton,$('save-detail'));recoveryButton.onclick=()=>renderRecovery();
drawIcons();

function toast(message){
  clearTimeout(toastTimeout);
  $('toast').textContent=message;
  $('toast').hidden=false;
  toastTimeout=setTimeout(()=>$('toast').hidden=true,3800);
}
function status(value){
  const labels={online:'Сохранено',saving:'Сохранение…',offline:'Нет связи',connecting:'Подключение…'};
  const node=$('save-state');
  node.dataset.status=value;
  node.querySelector('span').textContent=labels[value];
  node.title=labels[value];
  $('save-detail').textContent=labels[value]+' · На этом компьютере';
  $('connection').hidden=value!=='offline';
  $('connection').textContent='Нет связи с сервером. Восстанавливаем соединение. Оставьте вкладку открытой.';
  updateRestoreControls();
}
let exportWriteFailures=0;
const store=createSync({onState:render,onStatus:status,onPresence:showPeers,onError:message=>{exportWriteFailures++;toast(message);},
  onBoard:()=>{livepresent.close();presentation.close();mind.close();media.reset();studio.close();reader.reset();board=null;currentId=null;canvas.select(null);canvas.setState({objects:{}});chooseTool('select');autoFit=true;$('canvas').setAttribute('aria-busy','true');$('canvas').style.pointerEvents='none';},
  onRecovered:()=>toast('Доска восстановлена из резервной копии. Проверьте последние правки.')});
const hues=['#6244db','#147668','#a54970','#3a68a7','#af532b','#674b99'];
const index=Number.parseInt(store.actor.slice(0,6),16);
let me={actor:store.actor,name:'Участник '+(index%90+10),color:hues[index%hues.length]};
try {me.name=sessionStorage.getItem('meluet.'+store.actor)||me.name;}catch{}
store.setPresence(me);

const canvas=new CanvasBoard($('canvas'),{
  send:store.send, getBoardId:store.getBoardId, actor:store.actor, onPresence:store.setPresence, onTool:chooseTool,
  onSelect:select, onDraft:recoverText, onVote:vote, toast,
  onZoom:z=>$('scale').textContent=Math.round(z*100)+'%', getColor:()=>defaultColor
});
const session=createSessionUI({panel,timerPopover:timer,store,toast,
  focus:id=>{if(small.matches) togglePanel(false); goTo(id);},
  setVoting:active=>chooseTool(active?'vote':'select'),closePanel:()=>togglePanel(false),closeTimer:closePopups
});
const exchange=initExchange({root:$('exchange'),store,toast,fit,
  hasLocalEdits:()=>Boolean(document.querySelector('[contenteditable=true]')||canvas.drag?.moved||recovery.count),
  canConfirm:()=>$('save-state')?.dataset.status==='online',getWriteFailures:()=>exportWriteFailures,
  getViewportCenter:()=>{
    const items=Object.values(board.objects).filter(o=>!['edge','layer'].includes(o.type));
    const p=canvas.center();
    if(!items.length)return{x:Math.round(p.x-180),y:Math.round(p.y-110)};
    return {x:Math.round(Math.max(...items.map(o=>o.x+o.w))+60),y:Math.round(Math.min(...items.map(o=>o.y)))};
  }
});
const projectContext={store,canvas,toast,fit,onTool:chooseTool,getMe:()=>me,getPeers:()=>peers};
import {initStories} from './stories.js';
import {initTaskCard} from './taskcard.js';
import {initEstimate} from './estimate.js';
import {initWireframes} from './wireframes.js';
const projectTools={wireframes:initWireframes(projectContext),task:initTaskCard(projectContext),stories:initStories(projectContext),estimate:initEstimate(projectContext)};
const studio=initStudio({...projectContext,parseDelimited,projectTools});
import {initMaterials} from './materialui.js';
initMaterials({...projectContext,studio});
bind('open-materials',()=>{closePopups();togglePanel(false);});
const media=initMedia({store,canvas,toast,onTool:chooseTool,getName:()=>me.name,onLayout:insets,onDraft:recoverText});
const mind=initMind({store,canvas,toast,fit,onTool:chooseTool,autoButton:false});
const presentation=initPresentation({store,menu:$('files'),toast});
const layers=initLayers({store,canvas,toast});
const tables=initTables({store,canvas,toast});
const mindtree=initMindTree({store,canvas,toast});
const frames=initFrames({store,canvas,toast});
const livepresent=initLivePresentation({store,presentation,menu:$('files'),toast});
bind('templates-open',()=>studio.open());bind('empty-templates',()=>studio.open());
setupNotebook({canvas, store, showDialog});
const reader=branchReader({canvas,fit,goTo});
function insets(){
  canvas.setInsets(boardInsets(!panel.hidden && !small.matches));
}
function fit(){
  autoFit=true;insets();canvas.fit();
}
function goTo(id){
  reader.hide();
  if(!board.objects[id])return toast('Этого объекта уже нет на доске.');
  autoFit=false;
  if(canvas.view.z<.85)canvas.zoomBy(.9/canvas.view.z);
  canvas.focus(id);
}
function zoom(factor){autoFit=false;canvas.zoomBy(factor);}
function clock(){
  if(!board)return;
  const t=board.timer;
  const left=t.endAt===null?t.remaining:Math.max(0,(t.endAt-store.now())/1000);
  const showing=t.endAt!==null || t.remaining!==t.duration;
  const node=$('timer-toggle');
  node.querySelector('span').textContent=showing?formatTime(left):'';
  node.classList.toggle('running',showing);
  if(t.endAt && !left && t.endAt!==finishedAt){finishedAt=t.endAt;toast('Время вышло. Голосование завершается отдельно.');}
}
function render(next){
  const old=board;
  board=next;
  $('canvas').removeAttribute('aria-busy');$('canvas').style.pointerEvents='';
  document.title=board.title+' · Meluet';
  $('title').textContent=board.title;
  $('file-menu').title=board.title+' · Меню доски';
  $('empty').hidden=Object.keys(board.objects).length>0 || !['select','pan'].includes(tool);
  const v=board.voting;
  const count=v.votes[store.actor]?.length||0;
  $('session-toggle').querySelector('span').textContent=v.phase==='open'?'Голоса '+count+'/'+v.limit:v.phase==='closed'?'Итоги':'Голосование';
  canvas.setState(board);
  layers.update();
  tables.update();
  mindtree.update();
  reader.refresh(!old);
  frames.update();
  livepresent.update();
  session.update(board);
  clock();
  select(currentId);
  if(!old)fit();
  else if(old.voting.phase!==v.phase || old.voting.round!==v.round){
    if(v.phase==='open'){
      chooseTool('vote');
      if(small.matches)togglePanel(false);
      toast('Раунд начался. Выберите до '+v.limit+' стикеров.');
    }else if(v.phase==='closed' && old.voting.phase==='open'){
      togglePanel(true);
    }else if(v.phase==='idle'){chooseTool('select');fit();}
  }
}
function chooseTool(name){
  tool=name;
  canvas.setTool(name);
  if(name!=='select'){reader.hide();canvas.select(null);}
  document.querySelectorAll('#tools [data-tool]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.tool===name)));
  $('hint').textContent=tooltips[name]||'';
  $('hint').hidden=!tooltips[name];
  $('empty').hidden=!board||Object.keys(board.objects).length>0||!['select','pan'].includes(tool);
}
function select(id){
  currentId=id;
  const node=board?.objects[id];
  $('context').hidden=!node||tool==='vote';
  if(!node)return;
  $('swatches').hidden=node.type!=='sticky';
  $('duplicate').hidden=node.type==='edge';
  $('edit').hidden=node.type==='edge'||node.type==='table';
  $('swatches').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(node.color===b.dataset.color)));
}
function vote(id){
  const v=board.voting;
  if(v.phase!=='open'){togglePanel(true);return;}
  if(board.objects[id]?.type!=='sticky')return toast('Голосовать можно за стикеры.');
  store.send({type:'vote',round:v.round,id}).catch(()=>{});
}
function togglePanel(show){
  closePopups();
  panel.hidden=!show;
  $('session-toggle').setAttribute('aria-expanded',String(show));
  if(show&&board?.voting.phase==='open')chooseTool('vote');
  insets();
  if(!small.matches&&autoFit)fit();
}
function closePopups(){
  for(const [id,target] of Object.entries(popups)){
    $(target).hidden=true;
    $(id).setAttribute('aria-expanded','false');
  }
}
function avatar(person){
  const label=person.name.startsWith('Участник ')?person.name.slice(9):person.name.split(/\s+/).slice(0,2).map(s=>s.slice(0,1)).join('').toUpperCase();
  const el=element('span',label,'avatar');el.style.backgroundColor=person.color;el.title=person.name;
  return el;
}
function showPeers(list){
  peers=list.filter(p=>p.actor!==store.actor);
  canvas.setPeers(peers);
  livepresent.onPresence(peers);
  const visible=[me,...peers];
  $('avatars').replaceChildren(...visible.slice(0,3).map(avatar));
  if(visible.length>3)$('avatars').append(element('span','+'+(visible.length-3),'avatar'));
  $('people-list').replaceChildren(...visible.map(p=>{
    const row=element('div');row.append(avatar(p),element('span',p.name+(p===me?' (вы)':'')));return row;
  }));
}
function showDialog(title){
  closePopups();
  restoreView?.controller?.abort();restoreView=null;restoreSession++;
  modal.removeAttribute('data-recovery-preview');
  modal.removeAttribute('data-recovery-id');recoveryView=null;
  $('dismiss').setAttribute('aria-label','Закрыть');$('dismiss').title='Закрыть';
  modal.querySelector('h2').textContent=title;
  $('modal-body').replaceChildren();
  if(!modal.open)modal.showModal();
  return $('modal-body');
}
function promptForm({title,body,value,max=160,label='Сохранить',onSubmit}){
  const root=showDialog(title),form=element('form'),actions=element('div',null,'modal-actions');
  if(body)form.append(element('p',body));
  const field=element('input');
  if(value!==undefined){
    field.value=value;field.required=true;field.maxLength=max;field.setAttribute('aria-label',title);
    form.append(field);
  }
  const cancel=element('button','Отмена'),ok=element('button',label,'primary');
  cancel.type='button';cancel.onclick=()=>modal.close();
  actions.append(cancel,ok);form.append(actions);root.append(form);
  if(value!==undefined){field.select();field.focus();}
  form.onsubmit=async e=>{
    e.preventDefault();
    if(value!==undefined&&!field.value.trim()){field.focus();return;}
    ok.disabled=true;
    try{await onSubmit(field.value.trim());modal.close();}
    catch(error){let p=form.querySelector('[role=alert]');if(!p){p=element('p');p.role='alert';form.append(p);}p.textContent=error.message;}
    finally{ok.disabled=false;}
  };
}
function updateRecovery(){
  recoveryButton.hidden=recovery.count===0;recoveryButton.textContent=`Черновики (${recovery.count})`;
  const entry=recovery.current;
  if(!entry||!recoveryView||!modal.open||recoveryView.id!==entry.id)return;
  recoveryView.root.toggleAttribute('data-unsaved-draft',recovery.hasUnsaved());
  recoveryView.help.textContent=(entry.context.kind==='comment-draft'?`Исходное обсуждение или сообщение изменилось либо было удалено. Несохранённый текст оставлен в этом окне. Доска: ${entry.context.boardTitle||'Исходная доска'}. Обсуждение: ${entry.context.commentTitle||'Без темы'}. Скопируйте нужный текст. `:entry.context.kind==='comment-reply'?`Не удалось подтвердить отправку ответа. Доска: ${entry.context.boardTitle||'Исходная доска'}. Обсуждение: ${entry.context.commentTitle||'Без темы'}. Проверьте его перед повторной отправкой. Скопируйте нужный текст. `:'На доске осталась версия с сервера. '+(canRestoreDraft(entry.context)?'Скопируйте или восстановите нужный текст. ':'Скопируйте нужный текст. '))+
    'Закрытие отбросит текущий черновик.'+(recovery.count>1?' Остальные останутся в очереди.':'');
  recoveryView.count.textContent=`Черновик ${recovery.position} из ${recovery.count}`;recoveryView.count.hidden=recovery.count<2;
  if(recovery.count>1){if(!recoveryView.next.isConnected)recoveryView.actions.append(recoveryView.next);}else recoveryView.next.remove();
  recoveryView.copy.disabled=copyingDrafts.has(entry.id);
  recoveryView.copy.textContent=entry.copied?'Скопировано':entry.copyFailed?'Нажмите Ctrl+C':'Копировать';
  if(recoveryView.restore)recoveryView.restore.disabled=restoringDrafts.has(entry.id);
}
function renderRecovery(){
  const entry=recovery.current;if(!entry)return;
  const root=showDialog('Не удалось сохранить правку');
  const help=element('p');root.append(help);
  modal.dataset.recoveryId=String(entry.id);
  $('dismiss').setAttribute('aria-label','Отбросить текущий черновик');$('dismiss').title='Отбросить текущий черновик';
  const count=element('p');count.dataset.recoveryCount='';count.setAttribute('role','status');
  const draft=element('textarea');draft.value=entry.text;draft.readOnly=true;draft.setAttribute('aria-label','Ваш текст');
  const actions=element('div',null,'modal-actions recovery-actions');
  const copy=element('button','Копировать','primary');
  copy.type='button';copy.dataset.recoveryCopy='';
  const next=element('button','Следующий черновик');next.type='button';next.dataset.recoveryNext='';
  const restore=canRestoreDraft(entry.context)?element('button','Сравнить и восстановить'):null;
  if(restore){restore.type='button';restore.dataset.recoveryRestore='';restore.onclick=()=>previewDraft(entry.id);}
  copy.onclick=async()=>{
    copyingDrafts.add(entry.id);updateRecovery();
    try{await navigator.clipboard.writeText(entry.text);recovery.markCopied(entry.id);}
    catch{recovery.markCopyFailed(entry.id);if(recoveryView?.id===entry.id)recoveryView.draft.select();}
    finally{copyingDrafts.delete(entry.id);updateRecovery();}
  };
  next.onclick=()=>{recovery.next();renderRecovery();};actions.append(copy);if(restore)actions.append(restore);
  root.append(count,draft,actions);recoveryView={id:entry.id,root,help,count,draft,copy,next,restore,actions};updateRecovery();draft.select();
}
function recoverText(text,context={}){
  recovery.add(text,{boardId:store.getBoardId(),boardTitle:board?.title||'Доска',...context});
  if(modal.open&&recoveryView)updateRecovery();else renderRecovery();
}
function dismissModal(){
  if(modal.dataset.recoveryPreview!==undefined){renderRecovery();return;}
  const id=modal.dataset.recoveryId;
  if(id!==undefined)recovery.discard(Number(id));
  modal.removeAttribute('data-recovery-id');recoveryView=null;modal.close();updateRecovery();
  if(id!==undefined&&recovery.count)renderRecovery();
}
function updateRestoreControls(){
  const view=restoreView;if(!view?.apply)return;
  const editable=['owner','editor'].includes(window.MeluetAccess?.role);
  const pending=store.hasPending()||restoringDrafts.has(view.entry.id);
  view.apply.disabled=view.phase!=='ready'||!view.target||view.target.locked||!editable||pending||store.getBoardId()!==view.entry.context.boardId;
  view.refresh.disabled=view.phase==='saving';
  if(view.phase==='ready'){
    const message=view.target.locked?'Сначала разблокируйте объект и его слой.':
      !editable?'Для восстановления нужны права редактора.':pending?'Дождитесь сохранения текущих правок.':'Проверьте оба текста и подтвердите замену.';
    // Sharing re-emits access events after DOM mutations; avoid feeding that observer.
    if(view.status.textContent!==message)view.status.textContent=message;
  }
}
async function previewDraft(id){
  const entry=recovery.find(id);if(!entry||!canRestoreDraft(entry.context))return;
  const root=showDialog('Восстановить текст'),session=restoreSession;
  modal.dataset.recoveryPreview=String(id);
  $('dismiss').setAttribute('aria-label','Назад к черновикам');$('dismiss').title='Назад к черновикам';
  const back=element('button','Назад к черновикам');back.type='button';back.dataset.restoreBack='';back.onclick=renderRecovery;
  const firstLine=(entry.context.baseText||'').trim().split('\n')[0],chars=Array.from(firstLine);
  const label=chars.slice(0,60).join('')+(chars.length>60?'…':'');
  const source=element('p',`Доска: ${entry.context.boardTitle||'Исходная доска'}. Объект: ${label||'Без текста'}`);root.append(source);
  const status=element('p');status.dataset.restoreStatus='';status.setAttribute('role','status');root.append(status);
  if(store.getBoardId()!==entry.context.boardId){
    status.textContent='Откройте исходную доску, затем сравните тексты и подтвердите восстановление.';
    const go=element('button','Открыть исходную доску','primary');go.type='button';go.dataset.restoreSource='';
    go.onclick=()=>{try{store.switchBoard(entry.context.boardId);previewDraft(id);}catch(error){status.textContent=error.message;}};
    const actions=element('div',null,'modal-actions recovery-actions');actions.append(back,go);root.append(actions);return;
  }
  const draftLabel=element('label','Ваш черновик'),draft=element('textarea');draft.value=entry.text;draft.readOnly=true;draft.setAttribute('aria-label','Ваш черновик');draftLabel.append(draft);
  const currentLabel=element('label','Текст на доске'),current=element('textarea');current.readOnly=true;current.setAttribute('aria-label','Текст на доске');currentLabel.append(current);
  const refresh=element('button','Обновить сравнение');refresh.type='button';refresh.dataset.restoreRefresh='';refresh.onclick=()=>previewDraft(id);
  const apply=element('button','Заменить текст','primary');apply.type='button';apply.disabled=true;apply.dataset.restoreApply='';
  const actions=element('div',null,'modal-actions recovery-actions');actions.append(back,refresh,apply);root.append(draftLabel,currentLabel,actions);
  const controller=new AbortController(),view={entry,session,root,status,current,apply,refresh,controller,target:null,phase:'loading'};
  restoreView=view;status.textContent='Получаем текущий текст с исходной доски…';
  apply.onclick=()=>applyDraft(view);
  const timeout=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch('/api/state?wait=0&board='+encodeURIComponent(entry.context.boardId),{cache:'no-store',signal:controller.signal});
    const payload=await response.json();if(!response.ok)throw Error(payload.error||'Не удалось получить текущий текст.');
    if(restoreView!==view||session!==restoreSession)return;
    view.target=draftRestoreTarget(entry.context,payload.state,store.getBoardId());current.value=view.target.text;view.phase='ready';updateRestoreControls();
  }catch(error){if(restoreView===view){view.phase='error';status.textContent=error.name==='AbortError'?'Не удалось получить текущий текст. Черновик сохранён.':error.message;updateRestoreControls();}}
  finally{clearTimeout(timeout);}
}
async function applyDraft(view){
  if(restoreView!==view||view.phase!=='ready'||restoringDrafts.has(view.entry.id))return;
  const {entry}=view;
  try{
    if(store.hasPending())throw Error('Дождитесь сохранения текущих правок.');
    if(!['owner','editor'].includes(window.MeluetAccess?.role))throw Error('Для восстановления нужны права редактора.');
    const command=draftRestoreCommand(entry,view.target,store.getBoardId());
    restoringDrafts.add(entry.id);view.phase='saving';view.status.textContent='Сохраняем текст…';updateRestoreControls();updateRecovery();
    const state=await store.send(command),object=state?.objects?.[entry.context.objectId];
    if(store.getBoardId()!==entry.context.boardId||object?.text!==entry.text||object?.type!==view.target.objectType)
      throw Error('Ответ получен, но на доске уже другой текст. Черновик сохранён; обновите сравнение.');
    const removed=recovery.discard(entry.id);updateRecovery();
    if(removed&&(restoreView===view||modal.dataset.recoveryId===String(entry.id))){if(recovery.count)renderRecovery();else{modal.removeAttribute('data-recovery-preview');modal.removeAttribute('data-recovery-id');recoveryView=null;restoreView=null;restoreSession++;modal.close();}}
    toast('Черновик восстановлен на исходной доске');
  }catch(error){
    if(restoreView===view){view.phase='error';view.status.textContent=error.status===409?'Объект снова изменился. Черновик сохранён; обновите сравнение.':error.message;updateRestoreControls();}
    else if(recovery.find(entry.id))toast('Черновик сохранён. Откройте «Черновики» для продолжения.');
  }finally{restoringDrafts.delete(entry.id);updateRecovery();updateRestoreControls();}
}
function profile(){
  promptForm({title:'Ваше имя на доске',value:me.name,max:30,onSubmit:name=>{
    me.name=name;
    try{sessionStorage.setItem('meluet.'+store.actor,name);}catch{}
    store.setPresence({name});showPeers(peers);
  }});
}
function help(){
  const root=showDialog('Как работать с доской');
  root.innerHTML='<p>Дважды нажмите на свободное место для новой идеи или на текст для правки. Перетащите стикер в подходящую четверть. У матрицы тяните за заголовок.</p><p>Откройте второе окно через меню доски. Для общего раунда выберите «Голосование». Нажмите на стикер ещё раз, чтобы забрать свой голос.</p>';
  const list=element('dl');
  for(const [name,key] of [['Стикер, текст, связь','N, T, L'],['Двигать холст','Пробел + мышь'],['Выделить несколько','Shift + мышь'],['Вставить таблицу','Ctrl+V'],['Найти','Ctrl+F'],['Сохранить текст','Ctrl+Enter'],['Копия объекта','Ctrl+D'],['Отменить мою правку','Ctrl+Z'],['Вся доска','0']]){
    const dd=element('dd');dd.append(element('kbd',key));list.append(element('dt',name),dd);
  }
  root.append(list);
}
function search(){
  const root=showDialog('Поиск по доске'),query=element('input'),results=element('div',null,'results');
  query.placeholder='Название или фрагмент текста';query.setAttribute('aria-label','Поиск');
  root.append(query,results);
  query.oninput=()=>{
    results.replaceChildren();
    for(const o of Object.values(board.objects).filter(o=>!['edge','layer'].includes(o.type) && o.text.toLowerCase().includes(query.value.toLowerCase())).slice(0,60)){
      const item=element('button',(o.type==='table'?'Таблица · '+JSON.parse(o.text).flat().join(' '):o.text).slice(0,100)||'Без текста');
      item.onclick=()=>{modal.close();goTo(o.id);};results.append(item);
    }
    if(!results.children.length)results.append(element('p','Совпадений нет.'));
  };
  query.oninput();query.focus();
}
function restoreDemo(){
  const {revision}=board;
  promptForm({title:'Вернуть пример?',
    body:'Текущая доска у всех участников, голоса и история отмены будут заменены. Сохраните копию через «Экспорт», если хотите вернуться к ней.',
    label:'Вернуть пример',onSubmit:async ()=>{
      const next=await fetch('/demo.json').then(r=>r.json());
      await store.send({type:'replace',revision,board:next});canvas.select(null);togglePanel(false);fit();
    }});
}
function invite(){
  closePopups();
  const w=window.open(location.href,'_blank','popup,width=1120,height=780');
  if(w)w.opener=null;else toast('Браузер заблокировал окно. Разрешите всплывающие окна или откройте этот адрес ещё раз.');
}
function duplicate(){
  if(canvas.duplicateSelected)return canvas.duplicateSelected();
  const selected=new Set(canvas.selectedIds);let expanded=true;while(expanded){expanded=false;for(const o of Object.values(board.objects))if(!selected.has(o.id)&&(selected.has(o.frame)||o.shape==='comment'&&selected.has(o.anchor))){selected.add(o.id);expanded=true;}}
  const nodes=Object.values(board.objects).filter(o=>selected.has(o.id)&&!['edge','layer'].includes(o.type));
  if(!nodes.length)return;
  const ids=new Map(nodes.map(o=>[o.id,crypto.randomUUID()])),groups=new Map();
  const all=[...nodes,...Object.values(board.objects).filter(o=>o.type==='edge'&&ids.has(o.from)&&ids.has(o.to))];
  const copies=all.map(obj=>{const copy={...obj,id:ids.get(obj.id)||crypto.randomUUID()};delete copy.version;
    if(obj.type==='edge'){copy.from=ids.get(obj.from);copy.to=ids.get(obj.to);}else{copy.x+=32;copy.y+=34;}
    if(copy.group){if(!groups.has(copy.group))groups.set(copy.group,crypto.randomUUID());copy.group=groups.get(copy.group);}if('mindParent'in copy)copy.mindParent=ids.get(copy.mindParent)||'';if(copy.frame)copy.frame=ids.get(copy.frame)||copy.frame;if(copy.anchor)copy.anchor=ids.get(copy.anchor)||copy.anchor;copy.locked=false;return copy;});
  store.send({type:'batch',revision:board.revision,changes:copies.map(object=>({action:'create',object}))}).then(()=>canvas.select(copies.map(o=>o.id))).catch(()=>{});
}
function undo(){store.send({type:'undo'}).then(()=>toast('Правка отменена')).catch(()=>{});}
function redo(){store.send({type:'redo'}).then(()=>toast('Правка повторена')).catch(()=>{});}
async function showBoards(createOnly=false){
  const root=showDialog(createOnly?'Новая доска':'Ваши доски'),list=element('div',null,'boards-list'),error=element('p');error.role='alert';
  const form=element('form'),input=element('input');input.placeholder='Название новой доски';input.setAttribute('aria-label','Название новой доски');input.maxLength=160;input.required=true;
  const actions=element('div',null,'modal-actions'),create=element('button','Создать чистую','primary'),copy=element('button','Сделать копию этой доски');copy.type='button';actions.append(copy,create);form.append(input,actions);root.append(list,form,error);
  async function load(){try{const r=await fetch('/api/boards',{cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error||'Не удалось загрузить доски.');list.replaceChildren();
    for(const item of data.boards){const button=element('button',undefined,'boards-row'),label=element('span',item.title),meta=element('small',item.id===store.getBoardId()?'Открыта':`${item.objects} объектов`);button.type='button';button.append(label,meta);button.setAttribute('aria-current',String(item.id===store.getBoardId()));
      if(item.error){button.disabled=true;button.title=item.error;meta.textContent='Ошибка чтения';}
      button.onclick=()=>{try{if(document.querySelector('[contenteditable=true]')||media.hasUnsavedCommentDraft())throw Error('Сохраните правку текста или отправьте комментарий перед переключением.');store.switchBoard(item.id);modal.close();}catch(e){error.textContent=e.message;}};list.append(button);}}
    catch(e){error.textContent=e.message;}}
  async function add(duplicate=false){create.disabled=copy.disabled=true;error.textContent='';try{if(store.hasPending())throw Error('Дождитесь сохранения правок.');const title=input.value.trim()||(duplicate?(board?.title||'Доска')+' · копия':'');if(!title)throw Error('Добавьте название новой доски.');
    if(media.hasUnsavedCommentDraft()&&!confirm(duplicate?'Сделать копию доски и отбросить несохранённый текст обсуждения?':'Создать новую доску и отбросить несохранённый текст обсуждения?'))return;
    const payload={actor:store.actor,opId:crypto.randomUUID(),title,...(duplicate?{sourceId:store.getBoardId()}:{})},response=await fetch('/api/boards',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось создать доску.');
    store.switchBoard(data.id);modal.close();toast(duplicate?'Копия создана. Исходная доска сохранена.':'Чистая доска создана.');}catch(e){error.textContent=e.message;}finally{create.disabled=copy.disabled=false;}}
  form.onsubmit=e=>{e.preventDefault();add();};copy.onclick=()=>add(true);
  if(createOnly){list.remove();copy.remove();input.focus();return;}
  await load();
}
function bindMenu(id,fn){bind(id,()=>{closePopups();fn();});}
for(const [id,target] of Object.entries(popups)){
  bind(id,()=>{
    const show=$(target).hidden;
    closePopups();
    if(show){$(target).hidden=false;$(id).setAttribute('aria-expanded','true');if(id==='timer-toggle')session.showTimer();}
  });
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.popup,#file-menu,#participants,#timer-toggle'))closePopups();
});
bindMenu('rename',()=>{const {revision,title}=board;promptForm({title:'Название доски',value:title,onSubmit:t=>store.send({type:'rename',title:t,revision})});});
bindMenu('import',()=>exchange.openImport());bindMenu('export',()=>exchange.openExport());
bindMenu('boards-menu',showBoards);
bindMenu('open-projects',()=>{togglePanel(false);studio.open('projects');});
bindMenu('open-mind',()=>{studio.close();togglePanel(false);mind.open();});
bindMenu('new',()=>showBoards(true));bindMenu('demo',restoreDemo);
bind('empty-matrix',()=>canvas.createAt({x:-530,y:-290},'matrix').then(fit));
bind('session-toggle',()=>togglePanel(panel.hidden));bind('invite',invite);bindMenu('file-invite',invite);
bind('profile',profile);bindMenu('file-profile',profile);bind('help',help);bindMenu('file-help',help);bind('search',search);bind('undo',undo);bind('redo',redo);
bind('scale',()=>zoom(1/canvas.view.z));bind('zoom-in',()=>zoom(1.25));bind('zoom-out',()=>zoom(.8));bind('fit',fit);
bind('dismiss',dismissModal);bind('duplicate',duplicate);bind('remove',()=>canvas.removeSelected());
modal.addEventListener('cancel',event=>{if(modal.dataset.recoveryId!==undefined||modal.dataset.recoveryPreview!==undefined){event.preventDefault();dismissModal();}});
window.addEventListener('meluet-access',updateRestoreControls);
bind('edit',()=>{
  const obj=board.objects[currentId];
  if(obj?.type==='matrix')promptForm({title:'Вопрос для команды',value:obj.text,max:85,onSubmit:text=>store.send({type:'batch',changes:[{action:'update',id:obj.id,version:obj.version,patch:{text}}]})});
  else if(obj)canvas.edit(obj.id);
});
for(const [color,label] of Object.entries(colors)){
  const b=element('button');b.title=label;b.setAttribute('aria-label',label);b.dataset.color=color;b.style.setProperty('--swatch','var(--'+color+')');
  b.onclick=()=>{
    defaultColor=color;
    const changes=[...canvas.selectedIds].map(id=>board.objects[id]).filter(o=>o?.type==='sticky'&&o.color!==color)
      .map(o=>({action:'update',id:o.id,version:o.version,patch:{color}}));
    if(changes.length)store.send({type:'batch',changes}).catch(()=>{});
  };
  $('swatches').append(b);
}
$('tools').onclick=e=>{
  const name=e.target.closest('button')?.dataset.tool;
  if(!name)return;
  if(small.matches)togglePanel(false);
  if(name==='table')return exchange.openTable();
  chooseTool(name);
  $('canvas').focus({preventScroll:true});
};
const inEditor=target=>target.closest('input,textarea,select,[contenteditable=true],dialog')||document.querySelector('dialog[open]');
initObjectClipboard({canvas,store,getState:()=>board,inEditor,toast});
document.addEventListener('paste',e=>{
  if(!board||inEditor(e.target))return;
  const text=e.clipboardData?.getData('text/plain');
  if(!text)return;
  e.preventDefault();
  if(/[\t\n\r]/.test(text))return exchange.openTable(text);
  const p=canvas.center(),id=crypto.randomUUID();
  store.send({type:'batch',changes:[{action:'create',object:{type:'sticky',id,x:p.x-91,y:p.y-59,w:182,h:118,color:defaultColor,text}}]}).then(()=>canvas.select(id)).catch(()=>{});
});
document.addEventListener('keydown',e=>{
  if(!board||inEditor(e.target)||e.altKey)return;
  if(e.code==='Escape'){
    closePopups();togglePanel(false);chooseTool('select');canvas.select(null);return;
  }
  const command=e.ctrlKey||e.metaKey;
  const action=command?{KeyZ:e.shiftKey?redo:undo,KeyY:redo,KeyD:duplicate,KeyF:search,KeyS:()=>exchange.openExport()}[e.code]:
    {Digit0:fit,Equal:()=>zoom(1.25),Minus:()=>zoom(.8),Slash:help,F1:help}[e.code];
  if(action){e.preventDefault();action();return;}
  if(command)return;
  const name={KeyN:'sticky',KeyV:'select',KeyH:'pan',KeyM:'matrix',KeyL:'connect',KeyT:'text'}[e.code];
  if(name){e.preventDefault();chooseTool(name);$('canvas').focus();}
  if(e.code==='Space'&&e.target===document.body){$('canvas').focus();e.preventDefault();}
});
$('canvas').addEventListener('wheel',()=>autoFit=false,{passive:true});
$('canvas').addEventListener('pointermove',e=>{if(e.buttons)autoFit=false;});
$('canvas').addEventListener('pointerleave',()=>store.setPresence({x:null,y:null}));
window.addEventListener('resize',()=>{insets();if(autoFit&&!document.querySelector('[contenteditable=true]'))fit();});
window.addEventListener('beforeunload',event=>{
  if(store.hasPending() || document.querySelector('[contenteditable=true]') ||
      recovery.hasUnsaved() || media.hasUnsavedCommentDraft()){event.preventDefault();event.returnValue='';}
});
window.addEventListener('pagehide',()=>store.stop());
window.addEventListener('pageshow',e=>{if(e.persisted)store.start();});
setInterval(clock,250);
showPeers([]);insets();store.start();
