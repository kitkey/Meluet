import {tr} from './i18n.js';
/** Editable UI kits made of ordinary frames/shapes/text; no screenshots stored. */
export const WIREFRAME_PATTERNS=[['form',tr('Form','Форма')],['navigation',tr('Navigation','Навигация')],['dialog',tr('Dialog','Диалог')],['cards',tr('Cards','Карточки')],['table',tr('Table','Таблица')]];
const clean=(value,fallback,max=100)=>{if(value===undefined||value==='')return fallback;if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error(tr(`Labels must contain 1 to ${max} characters.`,`Подписи должны содержать от 1 до ${max} символов.`));return value.trim();};
export function wireframeObjects(spec={},makeId=()=>crypto.randomUUID().replaceAll('-','')){
 if(!spec||typeof spec!=='object'||Array.isArray(spec))throw Error(tr('Enter the wireframe settings.','Укажите параметры макета.'));
 const kind=spec.pattern||'form',mobile=(spec.viewport||'desktop')==='mobile';
 if(!WIREFRAME_PATTERNS.some(([key])=>key===kind)||!['desktop','mobile'].includes(spec.viewport||'desktop'))throw Error(tr('Choose a wireframe type and screen size.','Выберите вид макета и экран.'));
 const title=clean(spec.title,WIREFRAME_PATTERNS.find(([key])=>key===kind)[1]),primary=clean(spec.primary,tr('Continue','Продолжить'),mobile&&kind==='dialog'?12:22),count=spec.count??4;
 if(!Number.isInteger(count)||count<1||count>8)throw Error(tr('Enter a number from 1 to 8.','Количество: от 1 до 8.'));
 const defaults={form:[tr('Name','Название'),tr('Email','Электронная почта'),tr('Comment','Комментарий')],navigation:[tr('Overview','Обзор'),tr('Tasks','Задачи'),tr('Reports','Отчёты'),tr('Settings','Настройки')],dialog:[tr('Save changes?','Сохранить изменения?')],cards:[tr('Card A','Карточка A'),tr('Card B','Карточка B'),tr('Card C','Карточка C')],table:mobile?[tr('Name','Название'),tr('Status','Статус')]:[tr('Name','Название'),tr('Status','Статус'),tr('Assignee','Ответственный'),tr('Due date','Срок')]};
 const labels=spec.labels===undefined||spec.labels===''?defaults[kind]:Array.isArray(spec.labels)?spec.labels:typeof spec.labels==='string'?spec.labels.split('\n').filter(s=>s.trim()):null;
 if(!labels||labels.length<1||labels.length>8)throw Error(tr('Enter 1 to 8 labels.','Укажите от 1 до 8 подписей.'));
 const names=labels.map(label=>{if(typeof label!=='string'||!label.trim())throw Error(tr('Labels cannot be blank.','Подписи не должны быть пустыми.'));return clean(label,undefined,80);});if(kind==='table'&&names.length>(mobile?2:6))throw Error(mobile?tr('Mobile tables can have up to 2 columns.','Для мобильной таблицы — до двух столбцов.'):tr('Desktop tables can have up to 6 columns.','Для таблицы — до шести столбцов.'));
 if(kind==='navigation'&&(names.length>(mobile?4:8)||names.some(name=>name.length>(mobile?12:16))))throw Error(mobile
  ?tr('Use up to 4 navigation labels of 12 characters each.','Навигация: до четырёх подписей по 12 символов.')
  :tr('Use up to 8 navigation labels of 16 characters each.','Навигация: до восьми подписей по 16 символов.'));
 const token=makeId();if(!/^[a-f0-9]{32}$/.test(token))throw Error(tr('Could not generate a wireframe ID. Try again.','Не удалось создать идентификатор макета.'));
 const frame='wf_'+token,objects=[];let serial=0;const W=mobile?390:1120,P=mobile?20:32;
 const uid=role=>frame+'_'+role+'_'+serial++;
 const group=()=>uid('component');
 const shape=(key,x,y,w,h,text='',extra={},component=group())=>{const o={id:uid(key),type:'shape',shape:key,x,y,w,h,text,fill:'#ffffff',stroke:'#c2cad5',strokeWidth:1,fontSize:16,ink:'#26313e',frame,group:component,...extra};objects.push(o);return o;};
 const text=(x,y,w,label,size=16,component=group())=>{const o={id:uid('caption'),type:'text',x,y,w,h:Math.max(28,Math.ceil(String(label).length/Math.max(5,Math.floor(w/(size*.65))))*size*1.4+8),text:label,fontSize:size,ink:'#26313e',frame,group:component};objects.push(o);return o;};
 const button=(x,y,w,label,component=group(),height=48,size=16)=>shape('round',x,y,w,height,label,{fill:'#e8edf5',stroke:'#8d9cb1',fontSize:size},component);
 const divider=(x,y,w)=>shape('rect',x,y,w,2,'',{fill:'#dce1e8',stroke:'none'});
 // Chrome is separately editable from each screen's content.
 shape('rect',0,0,W,64,'',{fill:'#f1f3f6',stroke:'none'});text(P,18,W-2*P-64,mobile?tr('App','Приложение'):tr('App / Workspace','Приложение / рабочая область'),18);button(W-P-44,10,44,'⋯');
 let H=640;
 if(kind==='form'){
  const left=mobile?P:240,width=mobile?W-2*P:640;let y=106;const heading=text(left,y,width,title,26);y+=heading.h+24;
  for(const name of names){const component=group(),caption=text(left,y,width,name,16,component);y+=caption.h+6;shape('round',left,y,width,52,tr('Enter a value','Введите значение'),{fill:'#fafbfc',ink:'#778391'},component);y+=80;}
  button(left,y,mobile?width:220,primary);H=y+96;
 }else if(kind==='navigation'){
  if(mobile){let y=102;const h=text(P,y,W-2*P,title,26);y+=h.h+24;shape('round',P,y,W-2*P,180,tr('Main content','Область содержимого'),{fill:'#fafbfc'});y+=208;shape('round',P,y,W-2*P,120,tr('More content','Дополнительный блок'),{fill:'#fafbfc'});H=y+244;const width=(W-2*P)/names.length;divider(P,H-104,W-2*P);names.forEach((name,i)=>button(P+i*width,H-84,width-6,name,group(),64,14));}
  else{const sidebar=shape('rect',0,64,240,600,'',{fill:'#f7f8fa',stroke:'none'});names.forEach((name,i)=>button(20,96+i*66,200,name));const heading=text(280,104,780,title,28),top=heading.y+heading.h+24;shape('round',280,top,372,224,tr('Main section','Главный блок'),{fill:'#fafbfc'});shape('round',676,top,412,224,tr('Second section','Второй блок'),{fill:'#fafbfc'});shape('round',280,top+248,808,188,tr('Page content','Содержимое страницы'),{fill:'#fafbfc'});H=Math.max(700,110+names.length*66,top+468);sidebar.h=H-64;}
 }else if(kind==='dialog'){
  H=720;const backdrop=shape('rect',P,96,W-2*P,H-128,'',{fill:'#eef0f3',stroke:'none'});
  const width=mobile?W-2*P:560,left=(W-width)/2,top=mobile?180:190,component=group();shape('round',left,top,width,350,'',{fill:'#ffffff',stroke:'#8d9cb1',strokeWidth:2},component);const heading=text(left+24,top+24,width-100,title,24,component);button(left+width-68,top+16,44,'×',component);const body=text(left+24,Math.max(top+112,heading.y+heading.h+24),width-48,names.join('\n'),16,component);const footer=Math.max(top+246,body.y+body.h+28);button(left+24,footer,(width-60)/2,tr('Cancel','Отмена'),component);button(left+36+(width-60)/2,footer,(width-60)/2,primary,component);objects.find(o=>o.group===component&&o.shape==='round').h=footer-top+76;H=Math.max(H,footer+132);backdrop.h=H-128;
 }else if(kind==='cards'){
  const columns=mobile?1:3,gap=20,width=(W-2*P-gap*(columns-1))/columns;const heading=text(P,100,W-2*P,title,26),top=heading.y+heading.h+24;
  let rowTop=top;
  for(let start=0;start<count;start+=columns){let maxHeight=0;for(let i=start;i<Math.min(start+columns,count);i++){const x=P+(i%columns)*(width+gap),component=group(),name=names[i%names.length],h=text(x+18,rowTop+20,width-36,name,22,component),description=text(x+18,h.y+h.h+14,width-36,tr('Short description. You can edit each part of the wireframe.','Краткое описание. Каждый элемент макета можно изменить.'),16,component),bottom=description.y+description.h+22;const border=shape('round',x,rowTop,width,bottom-rowTop+82,'',{fill:'#ffffff'},component);border.z=-1;button(x+18,bottom,width-36,primary,component);maxHeight=Math.max(maxHeight,border.h);}rowTop+=maxHeight+gap;}H=rowTop+44;
 }else{
  const heading=text(P,100,W-2*P,title,26),top=heading.y+heading.h+24,cw=(W-2*P)/names.length;
  const headerHeight=Math.max(64,...names.map(name=>Math.ceil(name.length/Math.max(5,Math.floor((cw-24)/11)))*24+24));
  names.forEach((name,c)=>shape('rect',P+c*cw,top,cw,headerHeight,name,{fill:'#eef1f6',fontSize:16}));
  for(let r=0;r<count;r++)for(let c=0;c<names.length;c++)shape('rect',P+c*cw,top+headerHeight+r*62,cw,62,c===0?tr('Row ','Строка ')+(r+1):c===1?tr('Value','Значение'):'—',{fill:r%2?'#f8f9fb':'#ffffff',fontSize:15});H=top+headerHeight+count*62+52;
 }
 if(H>10000||objects.length>900)throw Error(tr('This wireframe is too large. Try using fewer elements.','Макет слишком велик. Уменьшите количество элементов.'));
 // Make hit testing independent of JSON key order after undo, redo or reload.
 for(const [index,o] of objects.entries())if(o.z===undefined)o.z=index+1;
 const root={id:frame,type:'shape',shape:'frame',x:-16,y:-16,w:W+32,h:H+32,text:title+' · '+(mobile?tr('mobile','мобильный'):'desktop'),fill:'#ffffff',stroke:'#8d9cb1',strokeWidth:1,z:-1000,frameFit:true,fontSize:18,ink:'#26313e'};
 return{frameId:frame,objects:[root,...objects],width:W,height:H,pattern:kind,viewport:mobile?'mobile':'desktop'};
}
export function planWireframes(state,spec,makeId){
 if(!state?.objects||!Number.isInteger(state.revision))throw Error(tr('Wait for the board to connect.','Дождитесь подключения к доске.'));const result=wireframeObjects(spec,makeId);
 if(Object.keys(state.objects).length+result.objects.length>3000)throw Error(tr('A board can hold up to 3,000 objects.','На доске допускается до 3000 объектов.'));
 const nodes=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type)),dx=nodes.length?Math.max(...nodes.map(o=>o.x+o.w))+140:16,dy=16;
 const ids=new Set(Object.keys(state.objects));for(const o of result.objects){if(ids.has(o.id))throw Error(tr('This wireframe ID is already in use. Try inserting it again.','Идентификатор макета уже используется. Повторите вставку.'));ids.add(o.id);o.x+=dx;o.y+=dy;if(Math.abs(o.x)>1000000||Math.abs(o.y)>1000000)throw Error(tr('This wireframe extends beyond the edge of the board.','Макет выходит за доступную область доски.'));}
 return{...result,command:{type:'batch',revision:state.revision,changes:result.objects.map(object=>({action:'create',object}))}};
}
