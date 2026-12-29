import {tr, lang} from './i18n.js';
/** Data-only meeting import. No imported field becomes an operation or HTML. */
export function parseTasks(data) {
  if(data?.format!=='meetbot-tasks'||data.version!==1||!Array.isArray(data.tasks)||data.tasks.length<1||data.tasks.length>100)throw Error(tr('Use a meetbot-tasks v1 file with 1 to 100 tasks.','Нужны meetbot-tasks версии 1 и от 1 до 100 задач.'));
  const seen=new Set();
  return data.tasks.map((task,index)=>{
    if(!task||typeof task!=='object'||Array.isArray(task))throw Error(tr(`Task ${index+1} must be an object.`,`Задача ${index+1}: нужен объект.`));
    const out={};
    for(const [key,max] of [['id',64],['title',160],['owner',64],['due',64],['time',8],['quote',400]]){
      const value=Object.hasOwn(task,key)?task[key]:(['id','title'].includes(key)?null:'');
      if(typeof value!=='string'||[...value].length>max||(['id','title'].includes(key)&&!value.trim()))throw Error(tr(`Invalid field ${key} in task ${index+1}.`,`Задача ${index+1}: некорректное поле ${key}.`));
      out[key]=value;
    }
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(out.id)||seen.has(out.id))throw Error(tr('Invalid or duplicate task ID.','Некорректный или повторяющийся id задачи.'));
    if(out.time&&!/^\d{2}:[0-5]\d:[0-5]\d$/.test(out.time))throw Error(tr('Enter the task time as HH:MM:SS.','Время задачи должно быть чч:мм:сс.'));
    seen.add(out.id);return out;
  });
}
function renderTask(task,language){
  const [owner,due,time,quote]=language==='ru'
    ?['Ответственный: ','Срок: ','Встреча: ','Цитата: ']
    :['Owner: ','Due: ','Meeting: ','Quote: '];
  return [task.title,task.owner&&owner+task.owner,task.due&&due+task.due,
    task.time&&time+task.time,task.quote&&quote+task.quote].filter(Boolean).join('\n');
}
export function taskText(task){return renderTask(task,lang);}
export function planTasks(tasks,state,center={x:0,y:0}){
  const changes=[],conflicts=[],duplicates=[];
  const shapes=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type));
  const left=shapes.length?Math.max(...shapes.map(o=>o.x+o.w))+64:center.x;
  const top=shapes.length?Math.min(...shapes.map(o=>o.y)):center.y;
  for(const task of tasks){
    const id='meetbot_'+task.id,text=taskText(task),meetingSource=JSON.stringify(task),existing=state.objects[id];
    if(existing){
      // A language switch must not turn an unchanged imported task into a conflict.
      const unchanged=existing.type==='sticky'&&existing.meetingSource===meetingSource&&
        (existing.text===text||existing.text===renderTask(task,lang==='ru'?'en':'ru'));
      (unchanged?duplicates:conflicts).push(task.id);
      continue;
    }
    const index=changes.length,x=left+(index%4)*380,y=top+Math.floor(index/4)*680;
    if(Math.abs(x)>1000000||Math.abs(y)>1000000)throw Error(tr('There’s no room beside the board. Move some objects and try again.','Рядом с доской нет места в допустимых координатах. Переместите объекты.'));
    changes.push({action:'create',object:{id,type:'sticky',x,y,w:340,h:640,text,color:'blue',meetingSource}});
  }
  return {changes,conflicts,duplicates};
}
