import {tr, apiFetch} from './i18n.js';
import {icon} from './icons.js';
// Operate: extend the existing tray, palette and controls. A scoped, explicit
// server acknowledgement is the only saved state. Drafts never enter the board.
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const btn=(text,action)=>{const n=el('button',text);n.type='button';n.onclick=action;return n;};
const board=()=>new URLSearchParams(location.search).get('board')||'default';
const actionTitle=tr('Collect ideas', 'Сбор идей');
const panelTitle=tr('Private brainstorming', 'Приватный сбор идей');
const closeTitle=tr('Close', 'Закрыть');
const retryTitle=tr('Retry the same request', 'Повторить тот же запрос');
const launch=btn(actionTitle,()=>void open());launch.id='ideas-open';launch.setAttribute('aria-controls','ideas-panel');launch.setAttribute('aria-expanded','false');
launch.setAttribute('aria-label',actionTitle);launch.title=actionTitle;
launch.replaceChildren(el('span',actionTitle));
launch.insertAdjacentHTML('afterbegin',icon('ideas'));
document.querySelector('#meeting').prepend(launch);
const panel=el('section');panel.id='ideas-panel';panel.className='tray';panel.hidden=true;panel.setAttribute('aria-label',panelTitle);document.body.append(panel);
let state=null,busy=false,context=board(),accessLost=false;
// Drafts stay in this tab only. A stale session draft is never auto-submitted.
const drafts=new Map();let fresh='',notice='',pending=null;
const opId=()=>crypto.randomUUID().replaceAll('-','');
const labels={
 idle:tr('Waiting to start', 'Сбор ещё не начат'),
 collecting:tr('Collecting ideas privately', 'Идёт приватный сбор'),
 revealed:tr('Ideas revealed on the board', 'Идеи раскрыты на доске'),
 cancelled:tr('Idea collection canceled', 'Сбор отменён')
};
async function request(payload){
 const response=await apiFetch('/api/ideas?board='+encodeURIComponent(context),{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
 const data=await response.json();if(!response.ok){const error=Error(data.error||tr('Could not reach the server.', 'Не удалось связаться с сервером.'));error.status=response.status;throw error;}return data;
}
function close(){panel.hidden=true;launch.setAttribute('aria-expanded','false');launch.focus();}
function sharingOff(){
 return !window.MeluetAccess?.pending&&window.MeluetAccess?.enabled===false;
}
function exchangePrompt(){
 const header=el('header');
 header.append(el('h2',panelTitle),btn(closeTitle,close));
 panel.replaceChildren(header,el('p',tr('Enable secure sharing so each participant sees only their own ideas until the owner reveals them.', 'Чтобы участники видели только свои ответы до конца сбора, включите безопасный обмен для этой доски.')));
 panel.append(btn(tr('Set up sharing', 'Настроить доступ'),()=>{
   close();
   if(document.querySelector('#sharing-panel')?.hidden)document.getElementById('share-open')?.click();
 }));
 panel.querySelector('button')?.focus();
}
async function open(){
 if(sharingOff()){
   panel.hidden=false;launch.setAttribute('aria-expanded','true');exchangePrompt();return;
 }
 panel.hidden=false;launch.setAttribute('aria-expanded','true');notice=tr('Joining brainstorming session…', 'Подключение к сбору…');render();
 try{state=await request({action:'join'});notice='';accessLost=false;}
 catch(error){notice=error.message;accessLost=error.status===403;}
 render();panel.querySelector('button')?.focus();
}
async function send(payload){
 if(busy||pending)return;busy=true;notice=tr('Saving to the server…', 'Сохраняем на сервере…');render();
 const operation={...payload,opId:opId()};pending=operation;
 try{state=await request(operation);pending=null;notice=tr('Saved on the server.', 'Подтверждено сервером.');return true;}
 catch(error){notice=error.message;accessLost=error.status===403;
  // Retain identical request for an ambiguous transport/disk acknowledgement.
  if(error.status&&error.status<500)pending=null;
  try{if(!accessLost)state=await request();}catch{}return false;
 }finally{busy=false;render();}
}
async function retry(){
 if(!pending||busy)return;busy=true;notice=tr('Checking save status…', 'Проверяем сохранение…');render();
 try{state=await request(pending);pending=null;notice=tr('The server confirmed your change. You can clear the text field.', 'Подтверждено сервером. Текст в поле можно очистить.');}
 catch(error){notice=error.message;accessLost=error.status===403;}
 finally{busy=false;render();}
}
function render(){
 panel.replaceChildren();const head=el('header'),closeButton=btn(closeTitle,close);head.append(el('h2',panelTitle),closeButton);panel.append(head);
 const status=el('p',state?labels[state.phase]:tr('Connecting', 'Подключение'));status.className='ideas-phase';panel.append(status);
 const message=el('p',notice);message.className='ideas-message';message.setAttribute('role','status');message.setAttribute('aria-live','polite');panel.append(message);
 const retryButton=pending?btn(retryTitle,()=>void retry()):null;
 if(retryButton)panel.append(retryButton);
 if(accessLost){panel.append(el('p',tr('You no longer have access. Open a valid invitation. Text you already viewed may still appear in this window.', 'Доступ потерян. Откройте действующее приглашение. Уже прочитанный текст может оставаться в этом окне.')));retained();return;}
 if(!state)return;
 const owner=state.role==='owner',canWrite=['owner','editor'].includes(state.role);
 panel.append(el('p',tr('Only you can see your ideas until the owner reveals them. Even the owner cannot read them beforehand. Tabs that share a browser cookie count as one participant.', 'До раскрытия идеи видны только вам. Владелец управляет сбором, но не читает чужие идеи. Вкладки одного браузера с общей cookie — один участник.')));
 if(state.phase==='collecting'){
  panel.append(el('p',tr('When the owner reveals the ideas, they become editable sticky notes on the board.', 'Раскрыть идеи всем может владелец доски. После раскрытия они станут обычными редактируемыми стикерами.')));
  if(canWrite){
   const label=el('label',tr('New idea · visible only to you', 'Новая идея · видна только вам'));
   const input=el('textarea');input.value=fresh;input.maxLength=20000;input.placeholder=tr('Write one idea', 'Запишите одну мысль');input.oninput=()=>{fresh=input.value;};label.append(input);panel.append(label);
   panel.append(btn(tr('Save idea', 'Сохранить идею'),async()=>{if(!fresh.trim()){notice=tr('Write your idea first.', 'Введите текст идеи.');render();return;}const text=fresh;
    if(await send({action:'create',sessionId:state.sessionId,text})){if(fresh===text)fresh='';render();}}));
   const list=el('div');list.className='ideas-list';list.append(el('h3',tr('Your saved ideas', 'Ваши подтверждённые идеи')));
   if(!state.ideas.length)list.append(el('p',tr('No saved ideas yet. They appear here when the server confirms the save.', 'Пока нет сохранённых идей. Они появятся здесь после ответа сервера.')));
   for(const idea of state.ideas){
    const key=state.sessionId+':'+idea.ideaId;const row=el('article');
    const savedTitle=tr('Idea · saved on the server', 'Идея · сохранена на сервере');
    const unsavedTitle=tr('Idea · unsaved changes', 'Идея · есть несохранённый текст');
    const label=el('label',drafts.has(key)?unsavedTitle:savedTitle);
    const input=el('textarea');input.maxLength=20000;input.value=drafts.has(key)?drafts.get(key):idea.text;
    input.oninput=()=>{
     if(input.value===idea.text)drafts.delete(key);else drafts.set(key,input.value);
     label.firstChild.textContent=drafts.has(key)?unsavedTitle:savedTitle;
    };label.append(input);row.append(label);
    const actions=el('div');actions.className='ideas-actions';
    actions.append(btn(tr('Save changes', 'Сохранить изменения'),async()=>{const text=input.value;if(await send({action:'update',sessionId:state.sessionId,ideaId:idea.ideaId,version:idea.version,text})){if(drafts.get(key)===text)drafts.delete(key);render();}}),
      btn(tr('Delete', 'Удалить'),async()=>{if(await send({action:'delete',sessionId:state.sessionId,ideaId:idea.ideaId,version:idea.version})){drafts.delete(key);render();}}));row.append(actions);list.append(row);
   }panel.append(list);
  }else panel.append(el('p',tr('Ask the owner for an editor link to add ideas.', 'Для участия нужна ссылка с правом редактирования.')));
  if(owner){const controls=el('div');controls.className='ideas-owner';controls.append(el('h3',tr('End idea collection', 'Завершить сбор')),el('p',tr('Reveal all saved ideas on this board or cancel to delete them without sharing.', 'Раскрытие опубликует все сохранённые идеи на этой доске. Отмена удалит закрытые идеи без публикации.')));
   controls.append(btn(tr('Reveal to everyone', 'Раскрыть всем'),()=>confirmAction('reveal')),btn(tr('Cancel collection', 'Отменить сбор'),()=>confirmAction('cancel')));panel.append(controls);}
 }else{
  if(owner)panel.append(btn(tr('Start collecting ideas', 'Начать новый сбор'),()=>void send({action:'start',revision:state.revision})));
  else panel.append(el('p',tr('The board owner starts each new session.', 'Новый сбор начинает владелец доски.')));
  retained();
 }
 for(const button of panel.querySelectorAll('button'))if(button!==closeButton)button.disabled=busy||Boolean(pending&&button!==retryButton);
}
function retained(){
 if(fresh||drafts.size){const box=el('details');box.append(el('summary',tr('Unsaved drafts in this tab', 'Локальные несохранённые тексты')));
  box.append(el('p',tr('Drafts stay in this tab. Copy any you want to use in the next session.', 'Эти тексты не отправятся в новый сбор автоматически. Скопируйте нужное вручную.')));
  for(const text of [fresh,...drafts.values()].filter(Boolean)){const area=el('textarea');area.value=text;area.readOnly=true;area.setAttribute('aria-label',tr('Draft to copy', 'Текст для копирования'));box.append(area);}panel.append(box);}
}
function confirmAction(action){
 const block=el('div');block.className='ideas-confirm';
 block.append(el('p',action==='reveal'?
  tr('Everyone with access to this board will see all saved ideas. Reveal them now?', 'Все сохранённые идеи станут доступны всем, у кого есть доступ к доске. Раскрыть?'):
  tr('Cancel and delete all private ideas without sharing them?', 'Закрытые идеи будут удалены без публикации. Отменить сбор?')));
 block.append(btn(action==='reveal'?tr('Yes, reveal ideas', 'Да, раскрыть'):tr('Yes, cancel', 'Да, отменить'),()=>void send({action,sessionId:state.sessionId,revision:state.revision})),btn(tr('Keep collecting ideas', 'Продолжить сбор'),()=>render()));panel.append(block);block.querySelector('button').focus();
}
window.addEventListener('meluet-before-language-change',event=>{
 if(event.defaultPrevented)return;
 if(busy||pending){event.preventDefault();return;}
 if((fresh||drafts.size)&&!window.confirm(tr(
  'Changing the language reloads the board. Discard unsaved private ideas?',
  'Смена языка перезагрузит доску. Отбросить несохранённые идеи?'
 )))event.preventDefault();
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)close();});
setInterval(async()=>{
 if(panel.hidden||busy||sharingOff())return;
 if(board()!==context){context=board();state=null;accessLost=false;pending=null;notice=tr('The board changed. Rejoin the brainstorming session.', 'Доска изменена. Подключитесь к сбору заново.');render();return;}
 try{const next=await request();if(!state||next.revision!==state.revision||next.phase!==state.phase){state=next;render();}}
 catch(error){if(error.status===403){accessLost=true;notice=error.message;render();}}
},2000);
