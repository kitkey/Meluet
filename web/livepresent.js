import {tr} from './i18n.js';
import {initPresentationView} from './presentview.js';
/** Consent-based live following. Presence expires; no board/history mutations. */
import {boardSVG} from './exchange.js';
import {visibleObjects} from './layers.js';
import {frameViewBounds} from './framebounds.js';
import {frameBoard} from './frames.js';
export function initLivePresentation({store,presentation,menu,toast}){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const follow=el('button',tr('Follow presenter', 'Показ ведущего'),'live-follow-menu');follow.id='follow-presenter';follow.type='button';follow.disabled=true;menu.insertBefore(follow,document.getElementById('save-detail'));
 const broadcast=el('button',tr('Present to everyone', 'Начать общий показ'),'live-broadcast');broadcast.type='button';const mirror=el('button',tr('Present live', 'Общий показ'),'live-broadcast');mirror.type='button';document.querySelector('.present-overview').insertBefore(broadcast,document.querySelector('.present-grid'));document.querySelector('.present-player-bar').append(mirror);
 const dialog=el('dialog',undefined,'live-follow-dialog');dialog.setAttribute('aria-label',tr('Live presentation', 'Живой показ ведущего'));const header=el('header'),title=el('h2',tr('Follow presenter', 'Показ ведущего')),leave=el('button',tr('Back to board', 'Вернуться к доске'));leave.type='button';header.append(title,leave);const viewport=el('div',undefined,'live-follow-viewport');dialog.append(header,viewport);document.body.append(dialog);
 const localView=initPresentationView({host:viewport});dialog.insertBefore(localView.controls,viewport);
 let peers=[],active=false,sequence=0,following=null,renderToken=0,paintTimer=null,lastKey='',refreshTimer=null,lastRevision=-1;
 function publish(){const role=window.MeluetAccess?.role||'owner';if(!['owner','editor'].includes(role)){active=false;return;}store.setPresence({presentation:{active,frameId:presentation.frameId||'',sequence:++sequence}});broadcast.textContent=active?tr('Stop presenting', 'Завершить общий показ'):tr('Present to everyone', 'Начать общий показ');mirror.textContent=active?tr('Stop presenting', 'Завершить показ'):tr('Present live', 'Общий показ');broadcast.setAttribute('aria-pressed',String(active));mirror.setAttribute('aria-pressed',String(active));}
 function toggle(){active=!active;publish();if(active)toast(tr('Presentation started. Participants can join from the board menu.', 'Общий показ включён. Участники могут добровольно присоединиться через меню доски.'));}
 broadcast.onclick=toggle;mirror.onclick=toggle;
 function stop(){localView.reset(null);following=null;renderToken++;lastKey='';clearTimeout(paintTimer);if(dialog.open)dialog.close();document.getElementById('file-menu').focus();}
 leave.onclick=stop;dialog.oncancel=e=>{e.preventDefault();stop();};
 const presenter=()=>peers.find(p=>p.actor===following);
 async function paint(){
  if(!following||!dialog.open)return;const person=presenter();if(!person?.presentation?.active){stop();toast(tr('The presenter stopped sharing or disconnected.', 'Ведущий завершил показ или отключился.'));return;}
  const state=store.getState(),id=person.presentation.frameId||'',frame=id?visibleObjects(state).find(o=>o.id===id&&o.shape==='frame'):null;
  if(id&&!frame){localView.reset(null);title.textContent=tr('Frame hidden or deleted', 'Кадр скрыт или удалён');viewport.replaceChildren(el('p',tr('Waiting for the next frame.', 'Ожидаем следующий кадр ведущего.')));return;}
  const key=person.actor+':'+person.presentation.sequence+':'+state.revision;if(key===lastKey)return;lastKey=key;const token=++renderToken;
  title.textContent=person.name+' · '+(frame?(frame.text?.trim()||tr('Untitled frame', 'Кадр без названия')):tr('Entire board', 'Вся доска'));dialog.dataset.frame=id;dialog.dataset.revision=String(state.revision);
  try{
   const scene=frame?.frameFit===true?frameBoard(state,frame.id):state;let source;if(visibleObjects(scene).some(o=>o.type!=='edge'))source=(await boardSVG(scene)).source;else source=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><text x="80" y="200" font-size="24">${tr('This board is empty', 'На доске пока нет объектов')}</text></svg>`;
   if(token!==renderToken||!dialog.open)return;const doc=new DOMParser().parseFromString(source,'image/svg+xml'),root=doc.documentElement;root.querySelector('metadata')?.remove();if(frame){const b=frameViewBounds(scene,frame.id);root.setAttribute('viewBox',`${b.x} ${b.y} ${b.w} ${b.h}`);}root.setAttribute('preserveAspectRatio','xMidYMid meet');root.setAttribute('aria-label',title.textContent);root.setAttribute('role','img');viewport.replaceChildren(document.importNode(root,true));const values=root.getAttribute('viewBox').split(/[\s,]+/).map(Number);localView.reset({x:values[0],y:values[1],w:values[2],h:values[3]});
  }catch(e){if(token===renderToken)viewport.replaceChildren(el('p',e.message||tr('Could not refresh this frame.', 'Не удалось обновить кадр.')));}
 }
 function schedule(){clearTimeout(paintTimer);paintTimer=setTimeout(paint,90);}
 follow.onclick=()=>{const person=peers.filter(p=>p.presentation?.active).sort((a,b)=>a.actor.localeCompare(b.actor))[0];if(!person)return;presentation.close();following=person.actor;lastKey='';menu.hidden=true;dialog.showModal();leave.focus();schedule();};
 document.querySelector('.present-dialog').addEventListener('meluet-slide',()=>{if(active)publish();});document.querySelector('.present-dialog').addEventListener('close',()=>{if(active){active=false;publish();}});
 dialog.addEventListener('keydown',e=>{if(localView.key(e))return;if(e.key==='Escape'){e.preventDefault();stop();}if(['Delete','Backspace'].includes(e.key)||(e.ctrlKey||e.metaKey)&&['z','y','d','v','x'].includes(e.key.toLowerCase()))e.preventDefault();e.stopPropagation();});
 return {
  onPresence(list){peers=list.filter(p=>p.actor!==store.actor);const current=peers.filter(p=>p.presentation?.active).sort((a,b)=>a.actor.localeCompare(b.actor))[0];follow.disabled=!current;follow.textContent=current?tr('Follow · ', 'Следовать показу · ')+current.name:tr('Follow presenter', 'Показ ведущего');if(following)schedule();},
  update(){const revision=store.getState()?.revision;if(revision===lastRevision)return;lastRevision=revision;if(following)schedule();if(active){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>presentation.refresh?.(),120);}},
  close(){stop();if(active){active=false;publish();}}
 };
}
