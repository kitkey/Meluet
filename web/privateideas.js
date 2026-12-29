import {icon} from './icons.js';
// Operate: extend the existing tray, palette and controls. A scoped, explicit
// server acknowledgement is the only saved state. Drafts never enter the board.
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const btn=(text,action)=>{const n=el('button',text);n.type='button';n.onclick=action;return n;};
const board=()=>new URLSearchParams(location.search).get('board')||'default';
const launch=btn('Сбор идей',()=>void open());launch.id='ideas-open';launch.setAttribute('aria-controls','ideas-panel');launch.setAttribute('aria-expanded','false');
launch.setAttribute('aria-label','Сбор идей');launch.title='Сбор идей';
launch.replaceChildren(el('span','Сбор идей'));
launch.insertAdjacentHTML('afterbegin',icon('ideas'));
document.querySelector('#meeting').prepend(launch);
const panel=el('section');panel.id='ideas-panel';panel.className='tray';panel.hidden=true;panel.setAttribute('aria-label','Приватный сбор идей');document.body.append(panel);
let state=null,busy=false,context=board(),accessLost=false;
// Drafts stay in this tab only. A stale session draft is never auto-submitted.
const drafts=new Map();let fresh='',notice='',pending=null;
const opId=()=>crypto.randomUUID().replaceAll('-','');
const labels={idle:'Сбор ещё не начат',collecting:'Идёт приватный сбор',revealed:'Идеи раскрыты на доске',cancelled:'Сбор отменён'};
async function request(payload){
 const response=await fetch('/api/ideas?board='+encodeURIComponent(context),{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
 const data=await response.json();if(!response.ok){const error=Error(data.error||'Не удалось связаться с сервером.');error.status=response.status;throw error;}return data;
}
function close(){panel.hidden=true;launch.setAttribute('aria-expanded','false');launch.focus();}
function sharingOff(){
 return !window.MeluetAccess?.pending&&window.MeluetAccess?.enabled===false;
}
function exchangePrompt(){
 const header=el('header');
 header.append(el('h2','Приватный сбор идей'),btn('Закрыть',close));
 panel.replaceChildren(header,el('p','Чтобы участники видели только свои ответы до конца сбора, включите безопасный обмен для этой доски.'));
 panel.append(btn('Настроить доступ',()=>{
   close();
   if(document.querySelector('#sharing-panel')?.hidden)document.getElementById('share-open')?.click();
 }));
 panel.querySelector('button')?.focus();
}
async function open(){
 if(sharingOff()){
   panel.hidden=false;launch.setAttribute('aria-expanded','true');exchangePrompt();return;
 }
 panel.hidden=false;launch.setAttribute('aria-expanded','true');notice='Подключение к сбору…';render();
 try{state=await request({action:'join'});notice='';accessLost=false;}
 catch(error){notice=error.message;accessLost=error.status===403;}
 render();panel.querySelector('button')?.focus();
}
async function send(payload){
 if(busy||pending)return;busy=true;notice='Сохраняем на сервере…';render();
 const operation={...payload,opId:opId()};pending=operation;
 try{state=await request(operation);pending=null;notice='Подтверждено сервером.';return true;}
 catch(error){notice=error.message;accessLost=error.status===403;
  // Retain identical request for an ambiguous transport/disk acknowledgement.
  if(error.status&&error.status<500)pending=null;
  try{if(!accessLost)state=await request();}catch{}return false;
 }finally{busy=false;render();}
}
async function retry(){
 if(!pending||busy)return;busy=true;notice='Проверяем сохранение…';render();
 try{state=await request(pending);pending=null;notice='Подтверждено сервером. Текст в поле можно очистить.';}
 catch(error){notice=error.message;accessLost=error.status===403;}
 finally{busy=false;render();}
}
function render(){
 panel.replaceChildren();const head=el('header');head.append(el('h2','Приватный сбор идей'),btn('Закрыть',close));panel.append(head);
 const status=el('p',state?labels[state.phase]:'Подключение');status.className='ideas-phase';panel.append(status);
 const message=el('p',notice);message.className='ideas-message';message.setAttribute('role','status');message.setAttribute('aria-live','polite');panel.append(message);
 if(pending)panel.append(btn('Повторить тот же запрос',()=>void retry()));
 if(accessLost){panel.append(el('p','Доступ потерян. Откройте действующее приглашение. Уже прочитанный текст может оставаться в этом окне.'));retained();return;}
 if(!state)return;
 const owner=state.role==='owner',canWrite=['owner','editor'].includes(state.role);
 panel.append(el('p','До раскрытия идеи видны только вам. Владелец управляет сбором, но не читает чужие идеи. Вкладки одного браузера с общей cookie — один участник.'));
 if(state.phase==='collecting'){
  panel.append(el('p','Раскрыть идеи всем может владелец доски. После раскрытия они станут обычными редактируемыми стикерами.'));
  if(canWrite){
   const label=el('label','Новая идея · видна только вам');const input=el('textarea');input.value=fresh;input.maxLength=20000;input.placeholder='Запишите одну мысль';input.oninput=()=>{fresh=input.value;};label.append(input);panel.append(label);
   panel.append(btn('Сохранить идею',async()=>{if(!fresh.trim()){notice='Введите текст идеи.';render();return;}const text=fresh;
    if(await send({action:'create',sessionId:state.sessionId,text})){if(fresh===text)fresh='';render();}}));
   const list=el('div');list.className='ideas-list';list.append(el('h3','Ваши подтверждённые идеи'));
   if(!state.ideas.length)list.append(el('p','Пока нет сохранённых идей. Они появятся здесь после ответа сервера.'));
   for(const idea of state.ideas){
    const key=state.sessionId+':'+idea.ideaId;const row=el('article');const label=el('label','Идея · сохранена на сервере');const input=el('textarea');input.maxLength=20000;input.value=drafts.has(key)?drafts.get(key):idea.text;
    input.oninput=()=>{drafts.set(key,input.value);label.firstChild.textContent='Идея · есть несохранённый текст';};label.append(input);row.append(label);
    const actions=el('div');actions.className='ideas-actions';
    actions.append(btn('Сохранить изменения',async()=>{const text=input.value;if(await send({action:'update',sessionId:state.sessionId,ideaId:idea.ideaId,version:idea.version,text})){drafts.delete(key);render();}}),
      btn('Удалить',async()=>{if(await send({action:'delete',sessionId:state.sessionId,ideaId:idea.ideaId,version:idea.version})){drafts.delete(key);render();}}));row.append(actions);list.append(row);
   }panel.append(list);
  }else panel.append(el('p','Для участия нужна ссылка с правом редактирования.'));
  if(owner){const controls=el('div');controls.className='ideas-owner';controls.append(el('h3','Завершить сбор'),el('p','Раскрытие опубликует все сохранённые идеи на этой доске. Отмена удалит закрытые идеи без публикации.'));
   controls.append(btn('Раскрыть всем',()=>confirmAction('reveal')),btn('Отменить сбор',()=>confirmAction('cancel')));panel.append(controls);}
 }else{
  if(owner)panel.append(btn('Начать новый сбор',()=>void send({action:'start',revision:state.revision})));
  else panel.append(el('p','Новый сбор начинает владелец доски.'));
  retained();
 }
 for(const button of panel.querySelectorAll('button'))if(button.textContent!=='Закрыть')button.disabled=busy||Boolean(pending&&button.textContent!=='Повторить тот же запрос');
}
function retained(){
 if(fresh||drafts.size){const box=el('details');box.append(el('summary','Локальные несохранённые тексты'));
  box.append(el('p','Эти тексты не отправятся в новый сбор автоматически. Скопируйте нужное вручную.'));
  for(const text of [fresh,...drafts.values()].filter(Boolean)){const area=el('textarea');area.value=text;area.readOnly=true;area.setAttribute('aria-label','Текст для копирования');box.append(area);}panel.append(box);}
}
function confirmAction(action){
 const block=el('div');block.className='ideas-confirm';block.append(el('p',action==='reveal'?'Все сохранённые идеи станут доступны всем, у кого есть доступ к доске. Раскрыть?':'Закрытые идеи будут удалены без публикации. Отменить сбор?'));
 block.append(btn(action==='reveal'?'Да, раскрыть':'Да, отменить',()=>void send({action,sessionId:state.sessionId,revision:state.revision})),btn('Продолжить сбор',()=>render()));panel.append(block);block.querySelector('button').focus();
}
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)close();});
setInterval(async()=>{
 if(panel.hidden||busy||sharingOff())return;
 if(board()!==context){context=board();state=null;accessLost=false;pending=null;notice='Доска изменена. Подключитесь к сбору заново.';render();return;}
 try{const next=await request();if(!state||next.revision!==state.revision||next.phase!==state.phase){state=next;render();}}
 catch(error){if(error.status===403){accessLost=true;notice=error.message;render();}}
},2000);
