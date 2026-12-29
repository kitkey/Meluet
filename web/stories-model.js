import {tr} from './i18n.js';
/** Story maps use ordinary frames, stickies and release layers; no new schema. */
const ROOT=/^usm_([a-f0-9]{32})_map$/;
const clone=value=>JSON.parse(JSON.stringify(value));
const fresh=()=>crypto.randomUUID().replaceAll('-','');
const title=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>500)throw Error(tr('Enter a name between 1 and 500 characters.','Название: от 1 до 500 символов.'));return value.trim();};
const releaseTitle=value=>{const text=title(value);if(text.length>160)throw Error(tr('Release names can be up to 160 characters.','Название релиза: до 160 символов.'));return text;};
const prefix=id=>{if(!ROOT.test(id))throw Error(tr('Select a story map.','Выберите карту историй.'));return id.slice(0,-3);};
const role=(id,kind)=>id.startsWith(prefix(kind.mapId)+kind.name+'_');
const labelId=id=>id.replace('_release_','_release_label_');
export function storyMaps(state){return Object.values(state?.objects||{}).filter(o=>ROOT.test(o.id)&&o.type==='shape'&&o.shape==='frame');}
export function readStoryMap(state,mapId){
 const root=state.objects[mapId];if(!root||!ROOT.test(mapId)||root.shape!=='frame')throw Error(tr('This story map no longer exists.','Карта больше не существует.'));
 const all=Object.values(state.objects).filter(o=>o.id.startsWith(prefix(mapId)));
 const list=name=>all.filter(o=>role(o.id,{mapId,name}));
 const activities=list('activity').sort((a,b)=>a.x-b.x||a.id.localeCompare(b.id));
 const tasks=list('task').sort((a,b)=>a.x-b.x||a.id.localeCompare(b.id));
 const releases=list('release').filter(o=>!o.id.includes('_release_label_')).sort((a,b)=>a.z-b.z||a.id.localeCompare(b.id));
 const stories=list('story').sort((a,b)=>a.y-b.y||a.id.localeCompare(b.id));
 if(!activities.length||!tasks.length||!releases.length)throw Error(tr('The map is incomplete. Undo the deletion to restore the missing items.','Структура карты неполна. Восстановите удалённые элементы отменой.'));
 if(activities.some(o=>o.shape!=='frame'||o.frame!==mapId)||tasks.some(o=>o.shape!=='frame'||!activities.some(a=>a.id===o.frame))||releases.some(o=>o.type!=='layer')||stories.some(o=>!['sticky','task'].includes(o.type)||!tasks.some(t=>t.id===o.frame)||!releases.some(r=>r.id===o.layer)))throw Error(tr('The links in this story map changed outside the editor. Undo those changes before rearranging the map.','Связи карты изменены вне модуля. Восстановите их отменой перед перестройкой.'));
 return{root,all,activities,tasks,releases,stories};
}
function layout(objects,mapId){
 const m=readStoryMap({objects},mapId),x=m.root.x,y=m.root.y,header=130,gap=24;
 const columns=m.activities.flatMap(a=>m.tasks.filter(t=>t.frame===a.id));
 const width=t=>Math.max(240,...m.stories.filter(s=>s.frame===t.id&&s.type==='task').map(s=>Math.max(360,s.w)+24));
 const cardHeight=s=>s.type==='task'?Math.max(320,s.h):112;
 const heights=m.releases.map(r=>Math.max(136,...columns.map(t=>m.stories.filter(s=>s.frame===t.id&&s.layer===r.id).reduce((sum,s)=>sum+cardHeight(s)+24,0)))+48);
 const height=header+heights.reduce((a,b)=>a+b,0)+32;
 m.root.w=Math.max(700,190+columns.reduce((sum,t)=>sum+width(t)+gap,0));m.root.h=height;
 if(m.root.w>10000||height>10000)throw Error(tr('This story map is too large. Split it into smaller maps.','Карта слишком велика: разделите её на несколько карт.'));
 let cursor=x+170;
 for(const a of m.activities){const children=m.tasks.filter(t=>t.frame===a.id);a.x=cursor;a.y=y+38;a.w=Math.max(240,children.reduce((sum,t)=>sum+width(t)+gap,0)-gap);a.h=height-64;
  for(const t of children){t.x=cursor;cursor+=width(t)+gap;t.y=y+86;t.w=width(t);t.h=height-118;}
 }
 let top=y+header;
 m.releases.forEach((r,i)=>{r.z=i+1;let caption=objects[labelId(r.id)];if(!caption)objects[labelId(r.id)]=caption={id:labelId(r.id),type:'shape',shape:'label',text:r.name,x,y,w:150,h:60,fill:'none',stroke:'none',fontSize:18,ink:'#6250cf',frame:mapId};caption.text=r.name;caption.x=x+18;caption.y=top+20;
  for(const t of columns){let offset=20;for(const s of m.stories.filter(s=>s.frame===t.id&&s.layer===r.id)){const h=cardHeight(s);Object.assign(s,{x:t.x+12,y:top+offset,w:t.w-24,h});offset+=h+24;}}top+=heights[i];
 });
}
export function planStories(state,command,makeId=fresh){
 if(!state?.objects||!Number.isInteger(state.revision))throw Error(tr('Wait for the board to connect.','Дождитесь подключения к доске.'));
 const before=state.objects,objects=clone(before);let mapId=command.mapId,selected=null;
 const id=kind=>prefix(mapId)+kind+'_'+makeId().slice(0,12);
 const frame=(key,text,parent)=>({id:key,type:'shape',shape:'frame',x:0,y:0,w:700,h:700,text,fill:'#faf9fd',stroke:'#c7c0e0',strokeWidth:1,fontSize:18,ink:'#252431',frame:parent,z:-10,frameFit:true});
 const release=(key,text)=>({id:key,type:'layer',name:releaseTitle(text),visible:true,locked:false,z:100});
 const sticky=(key,text,task,rel)=>({id:key,type:'sticky',x:0,y:0,w:216,h:112,text,color:'yellow',frame:task,layer:rel});
 if(command.type==='create'){
  mapId='usm_'+makeId()+'_map';if(!ROOT.test(mapId)||objects[mapId])throw Error(tr('Could not generate a unique ID. Try again.','Не удалось выделить новый идентификатор.'));
  const nodes=Object.values(objects).filter(o=>o.type!=='edge'&&o.type!=='layer');const x=nodes.length?Math.max(...nodes.map(o=>o.x+o.w))+160:0;
  objects[mapId]=frame(mapId,title(command.title),'');objects[mapId].x=x;objects[mapId].y=0;
  const a=id('activity'),t=id('task'),r=id('release'),s=id('story');objects[a]=frame(a,tr('User activity','Действие пользователя'),mapId);objects[t]=frame(t,tr('User task','Задача пользователя'),a);objects[r]=release(r,tr('Release 1','Релиз 1'));objects[s]=sticky(s,tr('First user story','Первая пользовательская история'),t,r);selected=s;
 }else{
  const m=readStoryMap({objects},mapId);
  if(m.all.some(o=>o.locked)||m.all.some(o=>o.layer&&objects[o.layer]?.locked))throw Error(tr('Unlock the story map and its releases first.','Сначала разблокируйте карту и её релизы.'));
  const find=(key,list)=>{const o=list.find(o=>o.id===key);if(!o)throw Error(tr('The selected item no longer exists.','Выбранный элемент больше не существует.'));return o;};
  if(command.expectedVersion!==undefined){const target=objects[command.targetId];if(!target||target.version!==command.expectedVersion)throw Error(tr('Someone else changed this object. Refresh the form before saving.','Объект изменён другим участником. Обновите форму перед сохранением.'));}
  if(command.type==='activity'){const a=id('activity'),t=id('task');objects[a]=frame(a,title(command.title),mapId);objects[a].x=Math.max(...m.activities.map(a=>a.x))+1;objects[t]=frame(t,tr('New task','Новая задача'),a);objects[t].x=Math.max(...m.tasks.map(t=>t.x))+1;selected=a;}
  else if(command.type==='task'){const a=find(command.activityId,m.activities),t=id('task');objects[t]=frame(t,title(command.title),a.id);objects[t].x=Math.max(...m.tasks.map(t=>t.x))+1;selected=t;}
  else if(command.type==='release'){const r=id('release');objects[r]=release(r,title(command.title));selected=mapId;}
  else if(command.type==='story'){const t=find(command.taskId,m.tasks),r=find(command.releaseId,m.releases),s=id('story');objects[s]=sticky(s,title(command.title),t.id,r.id);objects[s].y=Math.max(0,...m.stories.map(s=>s.y))+1;selected=s;}
  else if(command.type==='rename'){const o=find(command.targetId,[m.root,...m.activities,...m.tasks,...m.releases]);o[o.type==='layer'?'name':'text']=o.type==='layer'?releaseTitle(command.title):title(command.title);selected=o.type==='layer'?mapId:o.id;}
  else if(command.type==='edit'||command.type==='split'){
   const s=find(command.targetId,m.stories),t=find(command.taskId,m.tasks),r=find(command.releaseId,m.releases);s.text=title(command.title);if(s.type==='task'&&s.text.length>200)throw Error(tr('Task titles can be up to 200 characters.','Название задачи: до 200 символов.'));s.frame=t.id;s.layer=r.id;selected=s.id;
   if(command.type==='split'){const key=id('story');objects[key]=sticky(key,title(command.secondTitle),t.id,r.id);objects[key].y=s.y+.1;selected=key;}
  }else if(command.type!=='arrange')throw Error(tr('Unknown story map action.','Неизвестное действие карты.'));
 }
 layout(objects,mapId);
 const changes=[];
 for(const [key,o]of Object.entries(objects)){
  const old=before[key];if(!old){delete o.version;changes.push({action:'create',object:o});continue;}
  const patch={};for(const field of Object.keys(o))if(!['id','type','version'].includes(field)&&JSON.stringify(o[field])!==JSON.stringify(old[field]))patch[field]=o[field];
  if(Object.keys(patch).length)changes.push({action:'update',id:key,version:old.version,patch});
 }
 if(!changes.length)throw Error(tr('No changes to save.','Нет изменений.'));if(changes.length>950||Object.keys(objects).length>3000)throw Error(tr('Too many objects for one action.','Слишком много объектов для одного действия.'));
 return{command:{type:'batch',revision:state.revision,changes},mapId,selected};
}
