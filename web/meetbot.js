/** Data-only meeting import. No imported field becomes an operation or HTML. */
export function parseTasks(data) {
  if(data?.format!=='meetbot-tasks'||data.version!==1||!Array.isArray(data.tasks)||data.tasks.length<1||data.tasks.length>100)throw Error('Нужны meetbot-tasks версии 1 и от 1 до 100 задач.');
  const seen=new Set();
  return data.tasks.map((task,index)=>{
    if(!task||typeof task!=='object'||Array.isArray(task))throw Error(`Задача ${index+1}: нужен объект.`);
    const out={};
    for(const [key,max] of [['id',64],['title',160],['owner',64],['due',64],['time',8],['quote',400]]){
      const value=Object.hasOwn(task,key)?task[key]:(['id','title'].includes(key)?null:'');
      if(typeof value!=='string'||[...value].length>max||(['id','title'].includes(key)&&!value.trim()))throw Error(`Задача ${index+1}: некорректное поле ${key}.`);
      out[key]=value;
    }
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(out.id)||seen.has(out.id))throw Error('Некорректный или повторяющийся id задачи.');
    if(out.time&&!/^\d{2}:[0-5]\d:[0-5]\d$/.test(out.time))throw Error('Время задачи должно быть чч:мм:сс.');
    seen.add(out.id);return out;
  });
}
export function taskText(task){
  return [task.title,task.owner&&'Ответственный: '+task.owner,task.due&&'Срок: '+task.due,task.time&&'Встреча: '+task.time,task.quote&&'Цитата: '+task.quote].filter(Boolean).join('\n');
}
export function planTasks(tasks,state,center={x:0,y:0}){
  const changes=[],conflicts=[],duplicates=[];
  const shapes=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type));
  const left=shapes.length?Math.max(...shapes.map(o=>o.x+o.w))+64:center.x;
  const top=shapes.length?Math.min(...shapes.map(o=>o.y)):center.y;
  for(const task of tasks){
    const id='meetbot_'+task.id,text=taskText(task),meetingSource=JSON.stringify(task),existing=state.objects[id];
    if(existing){(existing.type==='sticky'&&existing.text===text&&existing.meetingSource===meetingSource?duplicates:conflicts).push(task.id);continue;}
    const index=changes.length,x=left+(index%4)*380,y=top+Math.floor(index/4)*680;
    if(Math.abs(x)>1000000||Math.abs(y)>1000000)throw Error('Рядом с доской нет места в допустимых координатах. Переместите объекты.');
    changes.push({action:'create',object:{id,type:'sticky',x,y,w:340,h:640,text,color:'blue',meetingSource}});
  }
  return {changes,conflicts,duplicates};
}
