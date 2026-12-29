import {tr} from './i18n.js';
import {storyMaps,readStoryMap,planStories} from './stories-model.js';

function mapSummary({activities,tasks,stories}){
 const count=(n,one,many)=>n+' '+(n===1?one:many);
 return tr(
  [count(activities.length,'activity','activities'),count(tasks.length,'task','tasks'),count(stories.length,'story','stories')].join(' · '),
  `Действий: ${activities.length} · Задач: ${tasks.length} · Историй: ${stories.length}`
 );
}

/** Isolated story-map editor. All writes use the host store's batch/CAS/history. */
export function initStories({store,canvas,toast=()=>{},fit=()=>{},onTool=()=>{}}){
 const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const dialog=make('dialog',undefined,'stories-dialog'),head=make('header',undefined,'stories-head'),heading=make('h2',tr('User story map','Карта пользовательских историй')),closeButton=make('button',tr('Close','Закрыть'));heading.id='stories-heading-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',heading.id);closeButton.type='button';head.append(heading,closeButton);
 const help=make('p',tr('Group tasks by activity and add stories to each task. Each row represents a release. Moving a story only affects this map. You can also edit items on the canvas.','Действия → задачи → истории. Релиз задаёт горизонтальную полосу; перенос меняет только эту карту. Все элементы редактируются и на холсте.'),'stories-help'),status=make('p','', 'stories-status'),body=make('div',undefined,'stories-body');status.setAttribute('role','status');dialog.append(head,help,status,body);document.body.append(dialog);
 let mapId='',busy=false,generation=0,activeWrite=0,boardId=null,opener=null,timer=null,lastRevision=null;
 const editable=()=>['owner','editor'].includes(window.MeluetAccess?.role||'owner');
 const button=(label,action)=>{const b=make('button',label);b.type='button';b.onclick=action;return b;};
 const field=(label,control)=>{const wrap=make('label',label);control.setAttribute('aria-label',label);wrap.append(control);return wrap;};
 const input=(value='',multiline=false)=>{const n=make(multiline?'textarea':'input');n.value=value;n.maxLength=500;if(multiline)n.rows=3;return n;};
 const select=(items,value)=>{const n=make('select');for(const o of items){const option=make('option',o.name||o.text||o.id);option.value=o.id;n.append(option);}if(value)n.value=value;return n;};
 function close(){generation++;activeWrite++;busy=false;clearInterval(timer);timer=null;dialog.close();opener?.focus?.({preventScroll:true});}
 closeButton.onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 const boardChanged=()=>{if(dialog.open)close();};window.addEventListener('meluet-board',boardChanged);
 async function run(command){
  if(busy)return;
  const captured=store.getBoardId?.(),token=generation,current=()=>token===generation&&captured===store.getBoardId?.()&&dialog.open;let write=0;
  try{
   if(!editable())throw Error(tr('Only the owner and editors can change the story map.','Карту может изменять владелец или редактор.'));
   if(store.hasPending?.())throw Error(tr('Wait for the previous change to finish saving.','Дождитесь сохранения предыдущей правки.'));
   const state=store.getState(),plan=planStories(state,command);write=++activeWrite;busy=true;status.textContent=tr('Saving…','Сохранение…');body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=true);
   await store.send(plan.command);
   if(!current())return;
   mapId=plan.mapId;onTool('select');canvas.select(plan.selected);render();status.textContent=tr('Saved. You can undo this in one step.','Сохранено. Можно отменить одним действием.');
  }catch(error){if(current()){status.textContent=error.message;toast(error.message);}}
  finally{if(write&&write===activeWrite){busy=false;if(current()){body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=false);disable();}}}
 }
 function addForm(parent,label,command,extra={}){const form=make('form',undefined,'stories-add'),name=input('');name.placeholder=label;name.required=true;const add=make('button',tr('Add','Добавить'));add.type='submit';form.append(field(label,name),add);form.onsubmit=e=>{e.preventDefault();void run({...extra,type:command,mapId,title:name.value});};parent.append(form);}
 function renameForm(parent,o){const form=make('form',undefined,'stories-rename'),name=input(o.name||o.text||''),save=make('button',tr('Rename','Переименовать'));save.type='submit';form.append(field(tr('Name','Название'),name),save);form.onsubmit=e=>{e.preventDefault();void run({type:'rename',mapId,targetId:o.id,expectedVersion:o.version,title:name.value});};parent.append(form);}
 function render(){
  const state=store.getState();if(!state){status.textContent=tr('Wait for the board to connect.','Дождитесь подключения к доске.');return;}
  body.replaceChildren();lastRevision=state.revision;
  const maps=storyMaps(state),top=make('section',undefined,'stories-select');
  if(maps.length){if(!maps.some(o=>o.id===mapId))mapId=maps[0].id;const chooser=select(maps,mapId);chooser.dataset.storiesNavigation='true';chooser.onchange=()=>{mapId=chooser.value;render();};const show=button(tr('Show on canvas','Показать на холсте'),()=>{close();onTool('select');canvas.focus(mapId);fit();});show.dataset.storiesNavigation='true';top.append(field(tr('Story map','Карта на доске'),chooser),show);}
  addForm(top,tr('New map name','Название новой карты'),'create');body.append(top);
  if(!maps.length){body.append(make('p',tr('Create a story map to start with one activity, one task, one release and one story.','Создайте карту: появятся действие, задача, первый релиз и история.')));disable();return;}
  let m;try{m=readStoryMap(state,mapId);}catch(error){status.textContent=error.message;disable();return;}
  const summary=make('section',undefined,'stories-summary');summary.append(make('h3',mapSummary(m)));renameForm(summary,m.root);summary.append(button(tr('Arrange map','Упорядочить карту'),()=>void run({type:'arrange',mapId})));body.append(summary);
  const controls=make('section',undefined,'stories-controls'),actions=make('div'),releases=make('div');actions.append(make('h3',tr('Activities and tasks','Действия и задачи')));addForm(actions,tr('New activity','Новое действие'),'activity');
  for(const a of m.activities){const section=make('details');section.append(make('summary',a.text||tr('Activity','Действие')));renameForm(section,a);addForm(section,tr('New task','Новая задача'),'task',{activityId:a.id});for(const t of m.tasks.filter(t=>t.frame===a.id)){const row=make('div',undefined,'stories-task');row.append(make('strong',t.text));renameForm(row,t);section.append(row);}actions.append(section);}
  releases.append(make('h3',tr('Releases','Релизы')));addForm(releases,tr('New release','Новый релиз'),'release');for(const r of m.releases){const row=make('details');row.append(make('summary',r.name+(r.locked?tr(' · locked',' · заблокирован'):'')));renameForm(row,r);releases.append(row);}controls.append(actions,releases);body.append(controls);
  const create=make('form',undefined,'stories-new-story'),newText=input('',true),newTask=select(m.tasks),newRelease=select(m.releases),add=make('button',tr('Add story','Добавить историю'));add.type='submit';newText.required=true;create.append(make('h3',tr('New story','Новая история')),field(tr('Story text','Текст истории'),newText),field(tr('Task','Задача'),newTask),field(tr('Release','Релиз'),newRelease),add);create.onsubmit=e=>{e.preventDefault();void run({type:'story',mapId,title:newText.value,taskId:newTask.value,releaseId:newRelease.value});};body.append(create);
  const list=make('section',undefined,'stories-list');list.append(make('h3',tr('Stories by release','Истории по релизам')));
  for(const release of m.releases){const band=make('section',undefined,'stories-band');band.append(make('h4',release.name));const stories=m.stories.filter(s=>s.layer===release.id);if(!stories.length)band.append(make('p',tr('No stories yet. Move a story here or add a new one.','Пока нет историй. Перенесите сюда историю или добавьте новую.')));
   for(const story of stories){const card=make('details',undefined,'stories-card');card.append(make('summary',story.text||tr('Story','История')));const form=make('form'),value=input(story.text,true),task=select(m.tasks,story.frame),rel=select(m.releases,story.layer),second=input('',true),save=make('button',tr('Save changes','Сохранить / перенести'));save.type='submit';form.append(field(tr('Story text (first part if splitting)','Текст / первая часть'),value),field(tr('Move to task','Задача назначения'),task),field(tr('Move to release','Релиз назначения'),rel),save,field(tr('Second part (for splitting)','Вторая часть — для разбивки'),second),button(tr('Split into two stories','Разбить на две истории'),()=>void run({type:'split',mapId,targetId:story.id,expectedVersion:story.version,title:value.value,secondTitle:second.value,taskId:task.value,releaseId:rel.value})));form.onsubmit=e=>{e.preventDefault();void run({type:'edit',mapId,targetId:story.id,expectedVersion:story.version,title:value.value,taskId:task.value,releaseId:rel.value});};card.append(form);band.append(card);}list.append(band);
  }body.append(list);disable();
 }
 function disable(){if(!editable()){status.textContent=tr('View only. Only the owner and editors can change the map.','Режим просмотра: изменение доступно владельцу или редактору.');body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=n.dataset.storiesNavigation!=='true');}}
 return{open(){if(dialog.open)return;opener=document.activeElement;boardId=store.getBoardId?.();generation++;render();dialog.showModal();closeButton.focus();timer=setInterval(()=>{if(boardId!==store.getBoardId?.())return close();if(store.getState()?.revision!==lastRevision&&!busy){if(body.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select'))status.textContent=tr('The board changed. Your draft is still here. If your edits conflict, refresh the form.','Доска изменилась. Незавершённый ввод сохранён; при конфликте обновите форму.');else render();}},1000);},destroy(){generation++;activeWrite++;busy=false;clearInterval(timer);window.removeEventListener('meluet-board',boardChanged);dialog.remove();}};
}
