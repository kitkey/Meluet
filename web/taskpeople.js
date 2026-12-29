import {tr, locale} from './i18n.js';
/** Public presence references, never authorization/account credentials. */
const actorID=/^[A-Za-z0-9_-]{1,128}$/;
export const validParticipantActor=value=>typeof value==='string'&&(value===''||actorID.test(value));
export function participants(ctx,access=globalThis.window?.MeluetAccess){
 const me=ctx.getMe?.()||{},map=new Map(),add=(p,self=false)=>{if(!p||typeof p.actor!=='string'||!actorID.test(p.actor)||map.has(p.actor))return;map.set(p.actor,{actor:p.actor,name:(String(p.name||'').trim()||tr('Participant','Участник')).slice(0,160),self,online:true});};
 const selfActor=access?.enabled&&access.role!=='owner'&&typeof access.actor==='string'&&actorID.test(access.actor)?access.actor:me.actor;
 add({...me,actor:selfActor},true);for(const peer of ctx.getPeers?.()||[])add(peer);
 return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,locale)||a.actor.localeCompare(b.actor,'en'));
}
export function participantSuffix(person,roster){let size=6;while(size<person.actor.length&&roster.some(p=>p.actor!==person.actor&&p.actor.slice(-size)===person.actor.slice(-size)))size++;return person.actor.slice(-size);}
export function assignmentInfo(actor,snapshot,roster,{blocked=false}={}){
 if(blocked)return{title:snapshot||tr('Assignee','Ответственный'),status:tr('Different board','Другая доска'),detail:tr('This assignment belongs to the original draft.','Назначение относится к исходному черновику.')};
 if(!actor)return{title:snapshot||tr('Unassigned','Ответственный не назначен'),status:tr('Manual entry','Имя указано вручную'),detail:tr('This task is not linked to a participant. Matching names do not create a link.','Связь с участником не задана. Одинаковые имена не связываются автоматически.')};
 const member=roster.find(p=>p.actor===actor);
 return{title:snapshot||member?.name||tr('Participant','Участник'),status:member?tr('Online','В сети'):tr('Offline','Не в сети'),detail:member?tr(`${member.self?'You. ':''}Current name: ${member.name}. Name on the card: ${snapshot||'—'}.`,`${member.self?'Вы. ':''}По текущему списку участников. Имя сейчас: ${member.name}. В карточке: ${snapshot||'—'}.`):tr('This participant is offline. The task still has their name and participant ID.','Участник отсутствует в текущем списке. Имя и ссылка в карточке не сброшены.')};
}
export function mountTaskPeople({root,assignee,actorInput,ctx,canAssign,isBlocked}){
 const node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;},setText=(n,t)=>{if(n.textContent!==t)n.textContent=t;};
 const label=node('label',tr('Choose a participant','Выбрать участника')),picker=node('select');picker.setAttribute('aria-label',tr('Choose a participant','Выбрать участника'));picker.className='taskcard-participant-picker';label.append(picker);const refreshButton=node('button',tr('Refresh list','Обновить список'));refreshButton.type='button';const name=node('button');name.type='button';name.className='taskcard-person-name';name.setAttribute('aria-expanded','false');const info=node('section');info.className='taskcard-person-info';info.hidden=true;const heading=node('h3'),status=node('p'),detail=node('p');heading.tabIndex=-1;info.append(heading,status,detail);root.append(label,refreshButton,name,info);
 let selectedSnapshot=assignee.value,lastStamp='';
 const show=()=>{info.hidden=false;name.setAttribute('aria-expanded','true');refresh();heading.focus();};
 function refresh(){
  const blocked=!!isBlocked(),roster=blocked?[]:participants(ctx),actor=actorInput.value||'',snapshot=assignee.value||'',stamp=JSON.stringify([roster,actor,snapshot,blocked]);
  picker.disabled=!canAssign()||blocked;
  if(stamp!==lastStamp){lastStamp=stamp;picker.replaceChildren();const manual=node('option',tr('Enter a name manually','Имя вручную'));manual.value='';picker.append(manual);for(const person of roster){const option=node('option',`${person.name}${person.self?tr(' · you',' · вы'):''} · ${participantSuffix(person,roster)}`);option.value=person.actor;picker.append(option);}if(actor&&!roster.some(p=>p.actor===actor)){const offline=node('option',`${snapshot||tr('Participant','Участник')} · ${tr('offline','не в сети')} · ${actor.slice(-6)}`);offline.value=actor;picker.append(offline);}picker.value=actor;setText(name,snapshot||tr('Unassigned','Ответственный не назначен'));const value=assignmentInfo(actor,snapshot,roster,{blocked});setText(heading,value.title);setText(status,value.status);setText(detail,value.detail);}
 }
 picker.onchange=()=>{if(!canAssign()||isBlocked())return;const actor=picker.value;if(!actor){actorInput.value='';selectedSnapshot=assignee.value;refresh();return;}const person=participants(ctx).find(p=>p.actor===actor);if(!person){picker.value=actorInput.value||'';refresh();return;}actorInput.value=person.actor;assignee.value=person.name;selectedSnapshot=person.name;refresh();};
 const manual=()=>{if(actorInput.value&&assignee.value!==selectedSnapshot)actorInput.value='';refresh();};assignee.addEventListener('input',manual);refreshButton.onclick=()=>refresh();name.onclick=()=>info.hidden?show():(info.hidden=true,name.setAttribute('aria-expanded','false'));
 const commit=()=>{if(actorInput.value&&assignee.value!==selectedSnapshot)actorInput.value='';};refresh();return{refresh,show,commit,picker,info};
}
