import {tr} from './i18n.js';
import {validParticipantActor} from './taskpeople.js';
/** Native task-card fields; data stays ordinary editable board JSON. */
export const TASK_STATUS={todo:tr('To do','К выполнению'),'in-progress':tr('In progress','В работе'),blocked:tr('Blocked','Заблокирована'),done:tr('Done','Готово')};
export const TASK_PRIORITY={low:tr('Low','Низкий'),normal:tr('Normal','Обычный'),high:tr('High','Высокий'),urgent:tr('Urgent','Срочный')};
export const TASK_FIELDS=['text','taskDescription','taskAssignee','taskAssigneeActor','taskStatus','taskPriority','taskDue','taskTags','taskEstimate'];
export function validateTask(o){
 if(typeof o.text!=='string'||!o.text.trim()||o.text.length>200)throw Error(tr('Enter a task title between 1 and 200 characters.','Название задачи: от 1 до 200 символов.'));
 for(const[key,limit]of[['taskDescription',20000],['taskAssignee',160]])if(typeof(o[key]===undefined?'':o[key])!=='string'||(o[key]===undefined?'':o[key]).length>limit)throw Error(tr('A task field is too long.','Поле задачи слишком длинное.'));
 if(!validParticipantActor(o.taskAssigneeActor===undefined?'':o.taskAssigneeActor)||o.taskAssigneeActor&&!(o.taskAssignee||'').trim())throw Error(tr('A participant needs a public ID and a saved name.','Для участника нужны публичный ID и снимок имени.'));
 if(!Object.hasOwn(TASK_STATUS,o.taskStatus===undefined?'todo':o.taskStatus)||!Object.hasOwn(TASK_PRIORITY,o.taskPriority===undefined?'normal':o.taskPriority))throw Error(tr('Unknown task status or priority.','Неизвестный статус или приоритет.'));
 const due=o.taskDue===undefined?'':o.taskDue;if(typeof due!=='string'||due&&(due.startsWith('0000-')||!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))throw Error(tr('Enter a valid due date.','Укажите существующую дату срока.'));
 const tags=o.taskTags===undefined?[]:o.taskTags;if(!Array.isArray(tags)||tags.length>20||tags.some(t=>typeof t!=='string'||!t.trim()||t.length>40)||new Set(tags).size!==tags.length)throw Error(tr('Add up to 20 unique tags of 40 characters each.','Метки: до 20 уникальных значений по 40 символов.'));
 if(o.taskEstimate!=null&&(!Number.isFinite(o.taskEstimate)||o.taskEstimate<0||o.taskEstimate>1000000))throw Error(tr('Enter an estimate between 0 and 1,000,000 points.','Оценка: число баллов от 0 до 1000000.'));return o;
}
export function taskDraft(o){return{text:o?.type==='sticky'?(o.text||'').split('\n')[0].slice(0,200):o?.text||'',taskDescription:o?.type==='sticky'?o.text||'':o?.taskDescription||'',taskAssignee:o?.taskAssignee||'',taskAssigneeActor:o?.taskAssigneeActor||'',taskStatus:o?.taskStatus||'todo',taskPriority:o?.taskPriority||'normal',taskDue:o?.taskDue||'',taskTags:[...(o?.taskTags||[])],taskEstimate:o?.taskEstimate??null};}
export function taskLines(o){
 const estimate=o.taskEstimate==null?'—':o.taskEstimate;
 const points=o.taskEstimate==null?'—':`${estimate} ${estimate===1?'point':'points'}`;
 return [
  `${TASK_STATUS[o.taskStatus]||TASK_STATUS.todo} · ${TASK_PRIORITY[o.taskPriority]||TASK_PRIORITY.normal}`,
  o.text,o.taskDescription||'',
  tr(`Assignee: ${o.taskAssignee||'Unassigned'}`,`Ответственный: ${o.taskAssignee||'не назначен'}`),
  tr(`Due: ${o.taskDue||'Not set'} · Estimate: ${points}`,
     `Срок: ${o.taskDue||'не указан'} · Оценка: ${estimate} баллов`),
  o.taskTags?.length?tr('Tags: ','Метки: ')+o.taskTags.join(', '):''
 ].filter(Boolean);
}
export function renderTaskCard(el,o,onOpen){const node=(tag,cls,value)=>{const n=document.createElement(tag);n.className=cls;n.textContent=value;return n;};el.append(node('p','wb-task-state',taskLines(o)[0]),node('h3','wb-task-title',o.text),node('p','wb-task-description',o.taskDescription||tr('No description','Описание не добавлено')));const meta=node('div','wb-task-meta','');for(const [index,line]of taskLines(o).slice(o.taskDescription?3:2).entries()){if(index===0){const person=node('button','wb-local-ui wb-task-assignee',line);person.type='button';person.onclick=e=>{e.stopPropagation();onOpen?.('assignee');};person.onpointerdown=e=>e.stopPropagation();meta.append(person);}else meta.append(node('p','',line));}const open=node('button','wb-local-ui wb-task-open',tr('Open task','Открыть задачу'));open.type='button';open.onclick=e=>{e.stopPropagation();onOpen?.();};open.onpointerdown=e=>e.stopPropagation();el.append(meta,open);}
export function taskChange(draft,{target,center={x:180,y:160},id=crypto.randomUUID()}={}){validateTask(draft);const patch=Object.fromEntries(TASK_FIELDS.map(k=>[k,draft[k]]));if(target){if(!['sticky','task'].includes(target.type))throw Error(tr('Select a task or sticky note.','Выберите задачу или стикер.'));if(target.type==='sticky')Object.assign(patch,{type:'task',w:Math.max(target.w,360),h:Math.max(target.h,320)});return{action:'update',id:target.id,version:target.version,patch};}return{action:'create',object:{id,type:'task',x:Math.round(center.x-180),y:Math.round(center.y-160),w:360,h:320,color:'yellow',...patch}};}
