import {storyMaps,readStoryMap,planStories} from './stories-model.js';

/** Isolated story-map editor. All writes use the host store's batch/CAS/history. */
export function initStories({store,canvas,toast=()=>{},fit=()=>{},onTool=()=>{}}){
 const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const dialog=make('dialog',undefined,'stories-dialog'),head=make('header',undefined,'stories-head'),heading=make('h2','Карта пользовательских историй'),closeButton=make('button','Закрыть');heading.id='stories-heading-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',heading.id);closeButton.type='button';head.append(heading,closeButton);
 const help=make('p','Действия → задачи → истории. Релиз задаёт горизонтальную полосу; перенос меняет только эту карту. Все элементы редактируются и на холсте.','stories-help'),status=make('p','', 'stories-status'),body=make('div',undefined,'stories-body');status.setAttribute('role','status');dialog.append(head,help,status,body);document.body.append(dialog);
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
   if(!editable())throw Error('Карту может изменять владелец или редактор.');
   if(store.hasPending?.())throw Error('Дождитесь сохранения предыдущей правки.');
   const state=store.getState(),plan=planStories(state,command);write=++activeWrite;busy=true;status.textContent='Сохранение…';body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=true);
   await store.send(plan.command);
   if(!current())return;
   mapId=plan.mapId;onTool('select');canvas.select(plan.selected);render();status.textContent='Сохранено. Можно отменить одним действием.';
  }catch(error){if(current()){status.textContent=error.message;toast(error.message);}}
  finally{if(write&&write===activeWrite){busy=false;if(current()){body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=false);disable();}}}
 }
 function addForm(parent,label,command,extra={}){const form=make('form',undefined,'stories-add'),name=input('');name.placeholder=label;name.required=true;const add=make('button','Добавить');add.type='submit';form.append(field(label,name),add);form.onsubmit=e=>{e.preventDefault();void run({...extra,type:command,mapId,title:name.value});};parent.append(form);}
 function renameForm(parent,o){const form=make('form',undefined,'stories-rename'),name=input(o.name||o.text||''),save=make('button','Переименовать');save.type='submit';form.append(field('Название',name),save);form.onsubmit=e=>{e.preventDefault();void run({type:'rename',mapId,targetId:o.id,expectedVersion:o.version,title:name.value});};parent.append(form);}
 function render(){
  const state=store.getState();if(!state){status.textContent='Дождитесь подключения к доске.';return;}
  body.replaceChildren();lastRevision=state.revision;
  const maps=storyMaps(state),top=make('section',undefined,'stories-select');
  if(maps.length){if(!maps.some(o=>o.id===mapId))mapId=maps[0].id;const chooser=select(maps,mapId);chooser.dataset.storiesNavigation='true';chooser.onchange=()=>{mapId=chooser.value;render();};const show=button('Показать на холсте',()=>{close();onTool('select');canvas.focus(mapId);fit();});show.dataset.storiesNavigation='true';top.append(field('Карта на доске',chooser),show);}
  addForm(top,'Название новой карты','create');body.append(top);
  if(!maps.length){body.append(make('p','Создайте карту: появятся действие, задача, первый релиз и история.'));disable();return;}
  let m;try{m=readStoryMap(state,mapId);}catch(error){status.textContent=error.message;disable();return;}
  const summary=make('section',undefined,'stories-summary');summary.append(make('h3',`${m.activities.length} действий · ${m.tasks.length} задач · ${m.stories.length} историй`));renameForm(summary,m.root);summary.append(button('Упорядочить карту',()=>void run({type:'arrange',mapId})));body.append(summary);
  const controls=make('section',undefined,'stories-controls'),actions=make('div'),releases=make('div');actions.append(make('h3','Действия и задачи'));addForm(actions,'Новое действие','activity');
  for(const a of m.activities){const section=make('details');section.append(make('summary',a.text||'Действие'));renameForm(section,a);addForm(section,'Новая задача','task',{activityId:a.id});for(const t of m.tasks.filter(t=>t.frame===a.id)){const row=make('div',undefined,'stories-task');row.append(make('strong',t.text));renameForm(row,t);section.append(row);}actions.append(section);}
  releases.append(make('h3','Релизы'));addForm(releases,'Новый релиз','release');for(const r of m.releases){const row=make('details');row.append(make('summary',r.name+(r.locked?' · заблокирован':'')));renameForm(row,r);releases.append(row);}controls.append(actions,releases);body.append(controls);
  const create=make('form',undefined,'stories-new-story'),newText=input('',true),newTask=select(m.tasks),newRelease=select(m.releases),add=make('button','Добавить историю');add.type='submit';newText.required=true;create.append(make('h3','Новая история'),field('Текст истории',newText),field('Задача',newTask),field('Релиз',newRelease),add);create.onsubmit=e=>{e.preventDefault();void run({type:'story',mapId,title:newText.value,taskId:newTask.value,releaseId:newRelease.value});};body.append(create);
  const list=make('section',undefined,'stories-list');list.append(make('h3','Истории по релизам'));
  for(const release of m.releases){const band=make('section',undefined,'stories-band');band.append(make('h4',release.name));const stories=m.stories.filter(s=>s.layer===release.id);if(!stories.length)band.append(make('p','Пока нет историй. Перенесите сюда историю или добавьте новую.'));
   for(const story of stories){const card=make('details',undefined,'stories-card');card.append(make('summary',story.text||'История'));const form=make('form'),value=input(story.text,true),task=select(m.tasks,story.frame),rel=select(m.releases,story.layer),second=input('',true),save=make('button','Сохранить / перенести');save.type='submit';form.append(field('Текст / первая часть',value),field('Задача назначения',task),field('Релиз назначения',rel),save,field('Вторая часть — для разбивки',second),button('Разбить на две истории',()=>void run({type:'split',mapId,targetId:story.id,expectedVersion:story.version,title:value.value,secondTitle:second.value,taskId:task.value,releaseId:rel.value})));form.onsubmit=e=>{e.preventDefault();void run({type:'edit',mapId,targetId:story.id,expectedVersion:story.version,title:value.value,taskId:task.value,releaseId:rel.value});};card.append(form);band.append(card);}list.append(band);
  }body.append(list);disable();
 }
 function disable(){if(!editable()){status.textContent='Режим просмотра: изменение доступно владельцу или редактору.';body.querySelectorAll('input,textarea,select,button').forEach(n=>n.disabled=n.dataset.storiesNavigation!=='true');}}
 return{open(){if(dialog.open)return;opener=document.activeElement;boardId=store.getBoardId?.();generation++;render();dialog.showModal();closeButton.focus();timer=setInterval(()=>{if(boardId!==store.getBoardId?.())return close();if(store.getState()?.revision!==lastRevision&&!busy){if(body.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select'))status.textContent='Доска изменилась. Незавершённый ввод сохранён; при конфликте обновите форму.';else render();}},1000);},destroy(){generation++;activeWrite++;busy=false;clearInterval(timer);window.removeEventListener('meluet-board',boardChanged);dialog.remove();}};
}
