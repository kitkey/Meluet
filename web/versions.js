import {tr, locale, apiFetch} from './i18n.js';
/** The version API is owner-only. Listing contains metadata, never snapshot content. */
const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const heading=tr('Version history', 'История версий');
const button=make('button',heading);button.id='versions-open';button.type='button';
const menu=document.getElementById('files');menu?.insertBefore(button,document.getElementById('save-detail'));
const dialog=make('dialog');dialog.className='present-dialog';dialog.style.padding='20px';dialog.setAttribute('aria-label',heading);document.body.append(dialog);
const actor='versions_'+crypto.randomUUID().replaceAll('-',''),currentBoard=()=>new URLSearchParams(location.search).get('board')||'default';let dialogBoard=currentBoard();

async function request(method,body){
 if(currentBoard()!==dialogBoard)throw Error(tr('The board changed. Reopen version history.', 'Доска сменилась. Откройте историю версий заново.'));
 const r=await apiFetch('/api/versions?board='+encodeURIComponent(dialogBoard),{
  method,
  headers:body?{'Content-Type':'application/json'}:{},
  body:body?JSON.stringify({...body,actor,opId:crypto.randomUUID()}):undefined
 });
 const v=await r.json();
 if(!r.ok)throw Error(v.error||tr('Could not open version history.', 'Не удалось открыть историю.'));
 return v;
}
let versions=[],busy=false,session=0;
button.onclick=async()=>{
 const opened=++session;
 const api=(method,body)=>{
  if(opened!==session)throw Error(tr('Reopen version history and try again.', 'Откройте историю версий заново и повторите попытку.'));
  return request(method,body);
 };
 dialogBoard=currentBoard();versions=[];dialog.replaceChildren();
 const h=make('h2',heading),close=make('button',tr('Close', 'Закрыть'));
 close.onclick=()=>{dialog.close();document.getElementById('file-menu').focus();};
 const header=make('header');header.className='present-overview-head';header.append(h,close);
 const description=make('p',tr(
  'Only the owner can manage snapshots. Restoring one creates a new board and leaves this board unchanged.',
  'Именованные снимки доступны владельцу. Восстановление создаёт отдельную доску и сохраняет текущую.'));
 description.className='present-description';
 dialog.append(header,description);
 const name=make('input');
 name.placeholder=tr('Snapshot name', 'Название снимка');name.maxLength=160;
 name.setAttribute('aria-label',name.placeholder);
 const fieldStyle='font:inherit;font-size:16px;min-height:44px;padding:8px 10px;border:1px solid #d6d3df;border-radius:6px;max-width:100%';
 name.style.cssText=fieldStyle+';flex:1 1 165px;min-width:0';
 const save=make('button',tr('Save snapshot', 'Сохранить снимок'));
 const row=make('div');row.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px';row.append(name,save);
 const date=make('input');date.type='date';date.setAttribute('aria-label',tr('Snapshot date', 'Дата снимка'));date.style.cssText=fieldStyle;
 const dateLabel=make('label',tr('Filter by date', 'Выбрать дату'));
 dateLabel.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';dateLabel.append(date);
 const list=make('select');list.setAttribute('aria-label',tr('Version to restore', 'Версия для восстановления'));
 list.style.cssText='display:block;width:100%;margin:16px 0;font-size:16px';
 const restore=make('button',tr('Restore as a new board', 'Восстановить в новую доску'));
 const status=make('p');status.setAttribute('role','status');
 restore.disabled=true;
 dialog.append(row,dateLabel,list,restore,status);
 function render(){
  list.replaceChildren();
  for(const v of versions){
   const created=new Date(v.createdAt);
   // Input dates are local YYYY-MM-DD values, irrespective of display language.
   if(date.value && created.toLocaleDateString('sv-SE')!==date.value)continue;
   const o=new Option(created.toLocaleString(locale)+' · v'+v.revision+' · '+v.name,v.id);
   o.disabled=!!v.damaged;list.add(o);
  }
  restore.disabled=![...list.options].some(o=>!o.disabled);
 }
 date.onchange=render;
 const run=async fn=>{if(busy)return;busy=true;save.disabled=restore.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;save.disabled=false;restore.disabled=![...list.options].some(o=>!o.disabled);}};
 save.onclick=()=>run(async()=>{
  if(!name.value.trim())throw Error(tr('Enter a snapshot name.', 'Введите название снимка.'));
  const response=await apiFetch('/api/state?board='+encodeURIComponent(dialogBoard));
  const state=await response.json();
  if(!response.ok)throw Error(state.error||tr('Could not load the board.', 'Не удалось загрузить доску.'));
  await api('POST',{action:'save',name:name.value.trim(),revision:state.state.revision});
  versions=(await api('GET')).versions;render();
  status.textContent=tr('Snapshot saved.', 'Снимок сохранён.');
 });
 restore.onclick=()=>run(async()=>{
  const v=versions.find(v=>v.id===list.value);
  const title=Array.from(v.name).slice(0,140).join('')+tr(' · restored', ' · восстановлено');
  const result=await api('POST',{action:'restore',id:list.value,title});
  status.replaceChildren(make('span',tr('New board created. ', 'Новая доска создана. ')));
  const link=make('a',tr('Open restored board', 'Открыть восстановленную доску'));
  link.href='/?board='+result.id;link.target='_blank';link.rel='noopener';status.append(link);
 });
 dialog.showModal();try{versions=(await api('GET')).versions;render();}catch(e){status.textContent=e.message;save.disabled=restore.disabled=true;}
};
const access=()=>{button.hidden=!!window.MeluetAccess&&window.MeluetAccess.role!=='owner';};window.addEventListener('meluet-access',access);access();

window.addEventListener('meluet-board',()=>{session++;busy=false;versions=[];if(dialog.open)dialog.close();});
