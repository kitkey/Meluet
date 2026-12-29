import {tr, apiFetch} from './i18n.js';
// Capability cookies are HttpOnly; the UI only receives the effective role.
import {pendingAccess} from './access.js';
import {icon} from './icons.js';
const labels={
 owner:tr('Owner', 'Владелец'),
 editor:tr('Editor', 'Редактор'),
 commenter:tr('Commenter', 'Комментарии'),
 viewer:tr('Viewer', 'Просмотр'),
 anonymous:tr('No access', 'Нет доступа')
};
const node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const button=(text,action)=>{const b=node('button',text);b.type='button';b.onclick=action;return b;};
const board=()=>new URLSearchParams(location.search).get('board')||'default';
let state=pendingAccess(), currentBoard='', accessEpoch=0, refreshTicket=null;
const share=tr('Share', 'Поделиться'),shareTitle=tr('Share board', 'Поделиться доской');
const launch=button(share,()=>{sheet.hidden=!sheet.hidden;launch.setAttribute('aria-expanded',String(!sheet.hidden));if(!sheet.hidden){render();sheet.querySelector('button')?.focus();}});
launch.replaceChildren(node('span',share));launch.insertAdjacentHTML('afterbegin',icon('invite'));launch.setAttribute('aria-label',shareTitle);launch.title=shareTitle;
launch.id='share-open';launch.setAttribute('aria-controls','sharing-panel');launch.setAttribute('aria-expanded','false');
document.querySelector('#meeting').prepend(launch);
const badge=node('span');badge.id='access-role';document.querySelector('#document').append(badge);
const sheet=node('section');sheet.id='sharing-panel';sheet.className='tray';sheet.hidden=true;sheet.setAttribute('aria-label',tr('Board access', 'Доступ к доске'));document.body.append(sheet);
async function request(payload,path='/api/sharing',requestBoard=board(),requestEpoch=accessEpoch,signal){
 const r=await apiFetch(path+'?board='+encodeURIComponent(requestBoard),{signal,method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
 const data=await r.json();
 if(requestEpoch!==accessEpoch||requestBoard!==board())throw Error(tr('This response belongs to a different board.', 'Доска сменилась. Ответ доступа устарел.'));
 if(!r.ok)throw Error(data.error||tr('Could not update board access.', 'Не удалось изменить доступ.'));
 return data;
}
function permissions(){
 document.documentElement.dataset.access=state.role;
 window.MeluetAccess={...state};window.dispatchEvent(new Event('meluet-access'));const caption=state.pending?tr('Checking access…', 'Проверяем доступ…'):state.enabled?labels[state.role]:'';if(badge.textContent!==caption)badge.textContent=caption;
 const restricted=['viewer','commenter','anonymous'].includes(state.role);
 const selector='#undo,#redo,#rename,#new,#demo,#import,#boards-menu,#open-projects,#open-materials,#templates-open,#timer-toggle,#session-toggle,#duplicate,#remove,#edit,#swatches button,#tools button[data-tool]:not([data-tool="pan"]):not([data-tool="select"]),.wb-shapes-launcher,.media-toolbar button:not(#comments-open),.media-toolbar input,#context button,.layers-panel button,.layers-panel input,.layers-panel select,.table-editor button,.table-editor input,.table-editor textarea,.table-editor select,.table-record select,.matrix-card select,.sprint-change,.mindtree-editor button,.mindtree-editor input,.wb-inspector button:not(.wb-close):not(.wb-inspector-expand),.wb-inspector input,.wb-inspector textarea,.wb-inspector select';
 for(const b of document.querySelectorAll(selector)){
  const allowed=state.role==='commenter'&&b.dataset.media==='comment';
  if(restricted&&!allowed){if(!b.dataset.accessDisabled){b.dataset.accessDisabled='true';b.disabled=true;}}
  else if(b.dataset.accessDisabled){delete b.dataset.accessDisabled;b.disabled=false;}
 }
 // Session and timer mutation controls can remain visible during a remote role downgrade.
 // Retain intrinsic busy/limit disabling when edit access returns. Navigation stays usable.
 for(const b of document.querySelectorAll('.session-panel button[data-action]:not([data-action="close"]),.session-panel button[data-remove],.session-panel input,.session-timer button[data-timer]:not([data-timer="close"]),.session-timer button[data-minutes],.session-timer input')){
  if(restricted){if(!Object.hasOwn(b.dataset,'sessionAccessDisabled'))b.dataset.sessionAccessDisabled=String(b.disabled);b.disabled=true;}
  else if(Object.hasOwn(b.dataset,'sessionAccessDisabled')){b.disabled=b.dataset.sessionAccessDisabled==='true';delete b.dataset.sessionAccessDisabled;}
 }
 for(const el of document.querySelectorAll('.media-thread textarea,.media-thread .media-primary,.media-thread .media-resolve,.media-thread .media-edit'))el.disabled=['viewer','anonymous'].includes(state.role);
}
async function refresh(){
 const requestBoard=board(),requestEpoch=accessEpoch;
 if(refreshTicket?.board===requestBoard&&refreshTicket.epoch===requestEpoch)return;
 const ticket={board:requestBoard,epoch:requestEpoch,controller:new AbortController()};refreshTicket=ticket;
 const wasPending=state.pending===true,current=()=>accessEpoch===requestEpoch&&board()===requestBoard&&refreshTicket===ticket;
 try{const received=await request(undefined,'/api/sharing',requestBoard,requestEpoch,ticket.controller.signal);if(!current())return;state=received;currentBoard=requestBoard;permissions();}
 catch(e){if(!current())return;state={enabled:true,role:'anonymous',error:e.message};permissions();}
 finally{const owned=current();if(refreshTicket===ticket)refreshTicket=null;if(owned&&wasPending&&!sheet.hidden){const restoreFocus=sheet.contains(document.activeElement);render();if(restoreFocus)sheet.querySelector('button')?.focus();}}
}
function changeAccessBoard(){
 accessEpoch++;const previous=refreshTicket;refreshTicket=null;previous?.controller.abort();
 state=pendingAccess();currentBoard='';permissions();
 const restoreFocus=!sheet.hidden&&sheet.contains(document.activeElement);render();if(restoreFocus)sheet.querySelector('button')?.focus();
 void refresh();
}

function render(){
 const viewEpoch=accessEpoch,viewBoard=board(),active=()=>viewEpoch===accessEpoch&&viewBoard===board(),check=()=>{if(!active())throw Error(tr('The board changed. Reopen sharing to check access.', 'Доска сменилась. Действие доступа остановлено.'));};
 sheet.replaceChildren();const head=node('header');head.append(node('h2',shareTitle),button(tr('Close', 'Закрыть'),()=>{sheet.hidden=true;launch.setAttribute('aria-expanded','false');launch.focus();}));sheet.append(head);
 if(state.pending){sheet.append(node('p',tr('Checking board access…', 'Проверяем доступ к доске…')));return;}
 const status=node('p',state.error||(state.enabled?tr('Private board · ', 'Приватная доска · ')+labels[state.role]:tr('Local mode · all windows can edit', 'Локальный режим · все окна могут редактировать')));sheet.append(status);
 const error=node('p');error.className='sharing-error';error.setAttribute('role','status');sheet.append(error);
 const run=async fn=>{try{check();error.textContent='';await fn(check);check();}catch(e){if(active())error.textContent=e.message;}};
 if(!state.enabled){
  sheet.append(node('p',tr('Secure sharing makes all boards private. This browser becomes the owner. Other browsers need an invitation. The server stays on this computer.', 'Безопасный обмен закроет все доски. Этот браузер станет владельцем; другие окна получат доступ только по приглашению. Сервер останется на этом компьютере.')));
  sheet.append(button(tr('Enable secure sharing', 'Включить безопасный обмен'),()=>run(async current=>{
   const result=await request({action:'enable'});current();await refresh();current();render();
   const area=node('div');area.className='sharing-key';
   area.append(node('strong',tr('Save your owner key', 'Сохраните ключ владельца')),
    node('p',tr('You need this key for MCP and after clearing cookies. It grants access to all boards.', 'Понадобится после очистки cookies и для MCP. Он даёт доступ ко всем доскам.')));
   const key=node('textarea');key.readOnly=true;key.value=result.credential;key.setAttribute('aria-label',tr('Owner key', 'Ключ владельца'));
   area.append(key,button(tr('Copy key', 'Скопировать ключ'),()=>run(()=>navigator.clipboard.writeText(result.credential))));sheet.append(area);
  })));
 }else if(state.role==='owner'){
  sheet.append(node('p',tr('Open the link in another browser on this computer. Anyone with the link gets the role you choose. Revoking the link also ends access in open windows.', 'Ссылка работает в другом браузере на этом компьютере. Каждый получивший ссылку получит выбранные права. Отзыв остановит и уже открытые окна.')));
  const row=node('div');row.className='sharing-row';const role=node('select');role.setAttribute('aria-label',tr('Link permissions', 'Права по ссылке'));
  for(const r of ['viewer','commenter','editor']){const o=node('option',labels[r]);o.value=r;role.append(o);}
  row.append(role,button(tr('Create link', 'Создать ссылку'),()=>run(async current=>{
   const result=await request({action:'invite',role:role.value});current();
   const link=location.origin+'/?invite='+encodeURIComponent(result.token);
   const output=node('div');output.className='sharing-link';
   const input=node('input');input.readOnly=true;input.value=link;input.setAttribute('aria-label',tr('Invite link', 'Ссылка приглашения'));
   output.append(input,button(tr('Copy', 'Скопировать'),()=>run(()=>navigator.clipboard.writeText(link))));sheet.append(output);
   await refresh();current();renderInvites();
  })));
  sheet.append(row);
  const list=node('div');list.id='sharing-invitations';sheet.append(list);renderInvites();
 }else if(state.role!=='anonymous')sheet.append(node('p',tr('The owner sets your permissions. Ask for a new link to change your role.', 'Права по этому приглашению задаёт владелец. Чтобы изменить права, попросите другую ссылку.')));
 if(state.enabled){
  const details=node('details');details.append(node('summary',tr('Sign in with an owner key', 'Войти с ключом владельца')));
  const input=node('input');input.type='password';input.autocomplete='off';input.setAttribute('aria-label',tr('Access key', 'Ключ доступа'));
  details.append(input,button(tr('Sign in', 'Войти'),()=>run(async current=>{
   const value=await request({credential:input.value.trim()},'/api/login');current();location.href='/?board='+value.board;
  })));
  sheet.append(details);
 }
 function renderInvites(){
  const list=sheet.querySelector('#sharing-invitations');if(!list)return;
  list.replaceChildren(node('h3',tr('Board invitations', 'Приглашения этой доски')));
  const entries=state.invitations||[];
  if(!entries.length)list.append(node('p',tr('No invitations yet.', 'Пока нет приглашений.')));
  for(const e of entries){
   const row=node('div');row.className='sharing-row';
   row.append(node('span',`${labels[e.role]} · ${e.revoked?tr('revoked', 'отозвано'):tr('active', 'действует')}`));
   if(!e.revoked)row.append(button(tr('Revoke', 'Отозвать'),()=>run(async current=>{
    await request({action:'revoke',id:e.id});current();await refresh();current();renderInvites();
   })));
   list.append(row);
  }
 }
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.hidden){sheet.hidden=true;launch.focus();}});
new MutationObserver(()=>permissions()).observe(document.body,{childList:true,subtree:true});
window.addEventListener('meluet-board',changeAccessBoard,{capture:true});
permissions();
setInterval(()=>{if(board()!==currentBoard||state.enabled)void refresh();},2000);
await refresh();
